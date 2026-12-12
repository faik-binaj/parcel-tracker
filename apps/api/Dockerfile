# Build stage: the Go toolchain stays out of the image that runs.
FROM golang:1.27.4-alpine AS build
WORKDIR /src

# Dependencies first, so editing code does not download them again.
COPY go.mod go.sum ./
RUN go mod download

COPY . .
# CGO off gives static binaries that need nothing from the runtime image.
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/api ./cmd/api \
 && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/simulator ./cmd/simulator

# Alpine, not scratch: the compose healthcheck needs wget to call /healthz.
FROM alpine:3.22
# The API needs no privileges, so it does not run as root.
RUN adduser -D -u 10001 app
COPY --from=build /out/api /out/simulator /usr/local/bin/
USER app
EXPOSE 8080
ENTRYPOINT ["api"]
