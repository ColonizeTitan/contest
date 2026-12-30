# Colonize Titan

A contest to create independent space colony plans, live at **https://colonizetitan.org**.

[![A settlement on Titan under its haze, with a spinning colony in orbit and Saturn behind it](site/og-preview.png)](https://colonizetitan.org)

Visitors fly a mission: they choose a ship and its people, land on Titan, and run the settlement until year 30, with a decision now and then. A finished mission becomes a plan that they can enter in the contest. They can also work shifts in a settlement that all visitors share, or write a plan with a branching story or by setting everything themselves, with a 30-year simulation and a budget. Anyone can fork a plan, even from one decision in its story.

## What is here

| Path | Contents |
| --- | --- |
| `site/` | The website. This folder is exactly what is deployed. |
| `site/_worker.js` | The server: accounts, plans, votes, comparisons, judging, grants, escrow records and the public ledger |
| `site/sim.js` | The mission simulation and the budget generator, with their assumptions |
| `site/mission.js` | The mission: the order of its parts, the choice of the next event, and its screen |
| `site/story.js` | The scenes and choices that the mission and the plan editor share |
| `site/grants.js`, `site/app.js`, `site/town.js` | The grant screens, the other screens, and the 3D settlement |
| `site/models.js` | The shapes in the 3D settlement: people, robots, buildings, tools and the transit ship |
| `site/scenes/` | Small pictures of the events. They are stills of the camera shots in `town.js` (`SHOTS`), for the plan editor and for browsers without 3D. |
| `site/vehicles/` | Pictures of the vehicles in the starting documents. They were made for this site, and are not figures from the documents. |
| `schema.sql` | The database tables (Cloudflare D1). It is safe to run more than once. |
| `PDFs/` | Eight of the documents that the plans start from. The site shows these files from the `master` branch at `https://colonizetitan.org/PDFs/`, so do not move or rename them. |
| `old/` | The original Twine prototype from 2016, and a shorter version of the Carroll paper |

## Run it on your computer

You need Node.js. There is no build step.

```
npx wrangler pages dev site --d1 DB=local --binding ADMIN_KEY=a-long-local-test-key
```

Run the tests with `node --test tests/*.mjs`. The site creates its tables on the first request. The administration page is at `/#/admin`.

## Deploy it

The site runs on Cloudflare Pages with a D1 database.

1. Create a D1 database, and bind it to the Pages project with the name `DB`.
2. Add a secret named `ADMIN_KEY`, with at least 16 random characters.
3. Deploy the folder with `npx wrangler pages deploy site --project-name colonizetitan`. As an alternative, zip the contents of `site/` (not the folder itself) and upload the .zip in the Cloudflare dashboard.

`ESCROW_EMAIL`, `ESCROW_API_KEY` and `ESCROW_ENV` are optional. They connect the grant records to Escrow.com. Never put a key in this repository.

If you run a copy at another address, change `https://colonizetitan.org` in `index.html`, `terms.html`, `privacy.html`, `robots.txt` and `sitemap.xml`.

## Grants

The site can record donations, panel judging, awards and escrow milestones. It never holds or moves money. Donations and rounds stay closed until a named sponsor, the legal checks and the approval of two officers are complete. This software does not make a grant program legal by itself. Ask a lawyer.

## Starting documents

About Titan:

* [Nixon, Lu and Ruliffson (2026), Titan's Resources and their Utilization](https://arxiv.org/abs/2606.06608) (preprint)
* [Oleson, Landis, Lorenz et al. (2022), Titan In-Situ Resource Utilization Sample Return](https://ntrs.nasa.gov/citations/20220016292) (NASA)
* [Gajeri, Aime and Kezerashvili (2020), A Titan mission using the Direct Fusion Drive](https://arxiv.org/abs/2009.12621)

Habitats and ships:

* [Benton et al. (2012)](https://colonizetitan.org/PDFs/Benton2012.pdf)
* [Sorensen (2005)](https://colonizetitan.org/PDFs/Sorensen2005.pdf)
* [Ashmore et al. (2001), Clarke Station](https://colonizetitan.org/PDFs/ClarkeStation2001.pdf)
* [Carroll (2010)](https://colonizetitan.org/PDFs/Carroll2010.pdf)
* [Longman and Skelton (2014)](https://colonizetitan.org/PDFs/Longman2013.pdf)
* [Hall (2016)](https://colonizetitan.org/PDFs/Hall2016.pdf)
* [Summerford (2012)](https://colonizetitan.org/PDFs/Colonized_Interstellar_Vessel.pdf)
* [Armstrong, editor (2017), Star Ark](https://colonizetitan.org/PDFs/Armstrong2017.pdf)
* [Janhunen (2020), Shielded Dumbbell L5 Settlement](https://arxiv.org/abs/2004.02241)
* [Infelise et al. (2025), Chrysalis](https://www.canva.com/design/DAGmr3ubC8E/LHHAeeAIGGQe_TkZVs-PXA/view), winner of the [Project Hyperion](https://www.projecthyperion.org/) contest

The files in `PDFs/` belong to their copyright owners, and the licenses below do not cover them. See [PDFs/README.txt](PDFs/README.txt). The newer papers are links to their publishers.

## To do

Done since 2016: submission queue, leaderboard, budget generator, bid tally database, risk analysis in each plan, and the contest's business logic.

Still open:

* a sponsor for the grant program
* auction plan
* customer deck and passenger ad video
* investor deck and video
* business plan: products, growth estimates, mission statement, key personnel, marketing, competition, operations, finances and risks

## History

Jim Salsman started the contest in December 2016 as a Twine story. This was its first flowchart:

![The first Twine flowchart](old/twinery.png)

## License

Copyright released under the GNU Affero General Public License, version 3 or any later version, or the Apache License 2.0, at your choice. By Jim Salsman, December 2016. See [LICENSE-AGPL-3.0.txt](LICENSE-AGPL-3.0.txt) and [LICENSE-Apache-2.0.txt](LICENSE-Apache-2.0.txt).

`site/vendor/` contains three.js (MIT) and the Overpass typeface (SIL Open Font License), with their own license files.
