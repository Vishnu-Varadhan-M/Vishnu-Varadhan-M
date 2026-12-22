package main

import (
	"os"
	"strings"
	"testing"
)

func TestFlattenSortsContributionDays(t *testing.T) {
	calendar := Calendar{
		Weeks: []Week{{ContributionDays: []ContributionDay{{ContributionCount: 2, Date: "2026-01-02"}, {ContributionCount: 1, Date: "2026-01-01"}}}},
	}

	days, err := flatten(calendar)
	if err != nil {
		t.Fatal(err)
	}
	if got, want := days[0].Date.Format("2006-01-02"), "2026-01-01"; got != want {
		t.Fatalf("first date = %s, want %s", got, want)
	}
	if got, want := sumCounts(days), 3; got != want {
		t.Fatalf("sumCounts = %d, want %d", got, want)
	}
	if got, want := activeDays(days), 2; got != want {
		t.Fatalf("activeDays = %d, want %d", got, want)
	}
}

func TestFlattenRejectsInvalidAndDuplicateDates(t *testing.T) {
	cases := []struct {
		name  string
		dates []string
	}{
		{name: "invalid date", dates: []string{"not-a-date"}},
		{name: "duplicate date", dates: []string{"2026-01-01", "2026-01-01"}},
	}
	for _, testCase := range cases {
		t.Run(testCase.name, func(t *testing.T) {
			week := Week{}
			for _, date := range testCase.dates {
				week.ContributionDays = append(week.ContributionDays, ContributionDay{ContributionCount: 1, Date: date})
			}
			_, err := flatten(Calendar{Weeks: []Week{week}})
			if err == nil {
				t.Fatal("flatten succeeded, want an error")
			}
		})
	}
}

func TestActivityHUDUsesCalendarValues(t *testing.T) {
	calendar := Calendar{TotalContributions: 2}
	days, err := flatten(Calendar{Weeks: []Week{{ContributionDays: []ContributionDay{{ContributionCount: 2, Date: "2026-01-01"}}}}})
	if err != nil {
		t.Fatal(err)
	}

	path := t.TempDir() + "/hud.svg"
	if err := renderHUD(calendar, days, path); err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	for _, expected := range []string{"2 contributions", ">2</text>", "2026"} {
		if !strings.Contains(string(raw), expected) {
			t.Errorf("HUD does not contain %q", expected)
		}
	}
}
