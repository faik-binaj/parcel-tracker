// Command simulator plays the carrier, including the awkward cases (duplicates, late events, bad signatures) the API must survive.
package main

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/faikbinaj/parcel-tracker/api/internal/services/signature"
)

// delayFromScenario is the --delay default: a negative pause cannot be asked for, so it can mean "not set".
const delayFromScenario = -1 * time.Second

type options struct {
	url      string
	secret   string
	tracking string
	scenario string
	delay    time.Duration
	spacing  time.Duration
}

func main() {
	opts, err := parseFlags(os.Args[1:], os.Getenv, os.Stderr)
	if err != nil {
		if errors.Is(err, flag.ErrHelp) {
			return
		}
		fmt.Fprintln(os.Stderr, "simulator:", err)
		os.Exit(2)
	}

	// The brief's carrier waits at most 5 seconds for a reply, so the simulator does too.
	client := &http.Client{Timeout: 5 * time.Second}
	failed, err := run(opts, client, os.Stdout, newRunID(), time.Now(), time.Sleep)
	if err != nil {
		fmt.Fprintln(os.Stderr, "simulator:", err)
		os.Exit(1)
	}
	if failed > 0 {
		os.Exit(1)
	}
}

func parseFlags(args []string, getenv func(string) string, errOut io.Writer) (options, error) {
	var opts options
	fs := flag.NewFlagSet("simulator", flag.ContinueOnError)
	fs.SetOutput(errOut)
	fs.StringVar(&opts.url, "url", "http://localhost:8080", "base URL of the API")
	fs.StringVar(&opts.secret, "secret", getenv("WEBHOOK_SECRET"), "webhook secret (defaults to $WEBHOOK_SECRET)")
	fs.StringVar(&opts.tracking, "tracking", "", "tracking number of an existing shipment, for example PT-100234")
	fs.StringVar(&opts.scenario, "scenario", "happy-path", "what to send; one of:\n"+describeScenarios())
	fs.DurationVar(&opts.delay, "delay", delayFromScenario, "pause between calls; by default 60s to 90s (random) for happy-path and 2s for the others")
	fs.DurationVar(&opts.spacing, "spacing", time.Second, "time between the events' occurredAt values")
	if err := fs.Parse(args); err != nil {
		return opts, err
	}

	if _, known := scenarios[opts.scenario]; !known {
		return opts, fmt.Errorf("unknown scenario %q; choose one of: %s", opts.scenario, strings.Join(scenarioNames(), ", "))
	}
	if opts.secret == "" {
		return opts, errors.New("no webhook secret: set WEBHOOK_SECRET or pass --secret")
	}
	// unknown-tracking brings its own number; every other scenario needs a real shipment.
	if opts.tracking == "" && opts.scenario != "unknown-tracking" {
		return opts, errors.New("--tracking is required (create a shipment in the app and use its tracking number)")
	}
	if opts.spacing <= 0 {
		return opts, errors.New("--spacing must be greater than zero")
	}
	return opts, nil
}

// newRunID keeps event ids unique across runs, so a scenario can be replayed on the same shipment.
func newRunID() string {
	b := make([]byte, 4)
	if _, err := rand.Read(b); err != nil {
		return fmt.Sprintf("%x", time.Now().UnixNano())
	}
	return hex.EncodeToString(b)
}

// run returns the number of unexpected answers so the process can exit non-zero and be used as a check.
func run(opts options, client *http.Client, out io.Writer, runID string, now time.Time, sleep func(time.Duration)) (int, error) {
	sc := scenarios[opts.scenario]
	steps := sc.build(builder{tracking: opts.tracking, runID: runID, end: now, spacing: opts.spacing})
	endpoint := strings.TrimRight(opts.url, "/") + "/webhooks/carrier"
	fmt.Fprintf(out, "scenario %s → %s\n", opts.scenario, endpoint)

	failed := 0
	// clock follows the pauses instead of reading the time again, so a run is the same with a fake sleep.
	clock := now
	for i, s := range steps {
		if i > 0 {
			pause := opts.delay
			if pause < 0 {
				pause = sc.pause()
			}
			// A long silent wait looks like a hang; say when the next call is due.
			if pause >= 10*time.Second {
				fmt.Fprintf(out, "      next event in %s\n", pause)
			}
			sleep(pause)
			clock = clock.Add(pause)
		}
		if sc.live {
			s.event.OccurredAt = clock.UTC().Format(time.RFC3339Nano)
		}
		status, answer, err := send(client, endpoint, opts.secret, s)
		if err != nil {
			return failed, fmt.Errorf("could not reach the API at %s: %w", opts.url, err)
		}

		verdict := "ok"
		if status != s.want {
			verdict = fmt.Sprintf("UNEXPECTED, wanted %d", s.want)
			failed++
		}
		fmt.Fprintf(out, "%d/%d  %-16s %-17s %-12s → %d %-10s %s", i+1, len(steps), s.event.Status, s.event.Location, s.event.EventID, status, answer, verdict)
		if s.note != "" {
			fmt.Fprintf(out, "  (%s)", s.note)
		}
		fmt.Fprintln(out)
	}

	if failed > 0 {
		fmt.Fprintf(out, "%d of %d calls got an unexpected answer\n", failed, len(steps))
	} else {
		fmt.Fprintf(out, "all %d calls answered as expected\n", len(steps))
	}
	return failed, nil
}

func send(client *http.Client, endpoint, secret string, s step) (int, string, error) {
	body, err := json.Marshal(s.event)
	if err != nil {
		return 0, "", err
	}

	var sig string
	switch s.signing {
	case signValid:
		sig = signature.Sign(secret, body)
	case signWrongSecret:
		sig = signature.Sign(secret+"-wrong", body)
	case signThenTamper:
		sig = signature.Sign(secret, body)
		body = bytes.Replace(body, []byte(s.event.TrackingNumber), []byte(s.event.TrackingNumber+"0"), 1)
	case signNone:
	}

	req, err := http.NewRequest(http.MethodPost, endpoint, bytes.NewReader(body))
	if err != nil {
		return 0, "", err
	}
	req.Header.Set("Content-Type", "application/json")
	if sig != "" {
		req.Header.Set(signature.Header, sig)
	}

	resp, err := client.Do(req)
	if err != nil {
		return 0, "", err
	}
	// The answer has been read by then; a failed close changes nothing we could act on.
	defer func() { _ = resp.Body.Close() }()

	return resp.StatusCode, summarize(resp.Body), nil
}

// summarize keeps each call to one log line, whatever shape the answer has.
func summarize(body io.Reader) string {
	var answer struct {
		Result string `json:"result"`
		Error  any    `json:"error"`
	}
	raw, _ := io.ReadAll(io.LimitReader(body, 4096))
	if json.Unmarshal(raw, &answer) != nil {
		return ""
	}
	if answer.Result != "" {
		return answer.Result
	}
	if msg, isText := answer.Error.(string); isText {
		return "(" + msg + ")"
	}
	if answer.Error != nil {
		return "(invalid fields)"
	}
	return ""
}
