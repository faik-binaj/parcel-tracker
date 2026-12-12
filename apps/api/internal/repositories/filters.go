package repositories

type ShipmentFilters struct {
	// Empty means any status.
	Statuses []string
	Search   string
	Page     int
	PageSize int
}

func (f ShipmentFilters) limit() int  { return f.PageSize }
func (f ShipmentFilters) offset() int { return (f.Page - 1) * f.PageSize }

type Metadata struct {
	CurrentPage  int `json:"current_page"`
	PageSize     int `json:"page_size"`
	FirstPage    int `json:"first_page"`
	LastPage     int `json:"last_page"`
	TotalRecords int `json:"total_records"`
}

func CalculateMetadata(total, page, pageSize int) Metadata {
	// An empty result still has one (empty) page, so last_page never drops below first_page.
	lastPage := max(1, (total+pageSize-1)/pageSize)
	return Metadata{
		CurrentPage:  page,
		PageSize:     pageSize,
		FirstPage:    1,
		LastPage:     lastPage,
		TotalRecords: total,
	}
}
