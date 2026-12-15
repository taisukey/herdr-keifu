# Publishing checklist

Public operations happen only on the maintainer's explicit word.
When the public repository is created, set up the same gatekeepers
as the other public repositories:

1. CodeQL (JavaScript) enabled, workflow permissions read-only.
2. Dependabot configured (zero dependencies; config still placed).
3. GitGuardian monitoring: add this repository to the perimeter,
   confirm the history scan reports no incidents.
4. FUNDING file present.
5. LICENSE present (MIT).
6. Topic `herdr-plugin` added (the marketplace indexes by topic;
   there is no review or sandbox on that side).
7. CI green on the first push.
8. keifu-tui 0.13.0 first: confirm the version exists on the npm
   registry and carries provenance attestation, and only then move
   this plugin's pinned npx fetch from 0.12.0 to 0.13.0 and drop the
   version gate for the npx path. A published version cannot be
   republished, so the pin must never point at an unverified release.
