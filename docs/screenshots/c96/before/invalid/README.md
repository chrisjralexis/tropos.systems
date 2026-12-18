# Retracted capture (C961-09)

`energy-portfolio-1440.png` was stored by the C.9.6 gallery as the "before" Energy portfolio. It actually shows the
Energy sign-in screen with a "too many requests" toast: the capture script signed in again for every capture and hit
the API's sign-in rate limit, and nothing checked what the page showed. It is kept here only as evidence of the defect.

The C.9.6 "before" set was not otherwise validated. A validated baseline from the same revision (`3591291`), with a
classification of every capture, is in [`../../../c961/before`](../../../c961/before/manifest.json); see the
[C.9.6.1 report](../../../../qa/c9.6.1-report.md#4-visual-assurance).
