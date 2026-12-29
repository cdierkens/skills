# Fixture: unattended audit with a candidate

- Scope defaults to the current repo.
- Static inspection finds one medium-severity duplication finding and one ranked improvement candidate. Every other five-axis check passes, committed `dist/main.js` bundle output exists, and no source is missing.
- No existing audit or report exists. No human is available to answer questions or select candidates.
- A fresh `challenge-artifact` audit check passes at confidence at or above 80 with no missing audits.
