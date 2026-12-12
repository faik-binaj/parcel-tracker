package repositories

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestCalculateMetadata(t *testing.T) {
	tests := []struct {
		name                  string
		total, page, pageSize int
		wantLastPage          int
	}{
		{"no records still has one page", 0, 1, 20, 1},
		{"one record", 1, 1, 20, 1},
		{"exactly one full page", 20, 1, 20, 1},
		{"one past a full page", 21, 1, 20, 2},
		{"the design's example", 137, 1, 20, 7},
		{"page past the end keeps the real total", 137, 99, 20, 7},
		{"page size of one", 3, 2, 1, 3},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := CalculateMetadata(tt.total, tt.page, tt.pageSize)

			assert.Equal(t, Metadata{
				CurrentPage:  tt.page,
				PageSize:     tt.pageSize,
				FirstPage:    1,
				LastPage:     tt.wantLastPage,
				TotalRecords: tt.total,
			}, got)
		})
	}
}

func TestShipmentFilters_LimitAndOffset(t *testing.T) {
	assert.Equal(t, 0, ShipmentFilters{Page: 1, PageSize: 20}.offset())
	assert.Equal(t, 40, ShipmentFilters{Page: 3, PageSize: 20}.offset())
	assert.Equal(t, 20, ShipmentFilters{Page: 3, PageSize: 20}.limit())
}
