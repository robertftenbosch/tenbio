# Tenbio — Uitgebreide Handleiding

Tenbio (codebase: `pathwaysfinder`) is een **Metabolic Pathway Designer** voor
synthetische biologie. Deze handleiding beschrijft installatie, alle
functies per tab, voorbeeldworkflows, de API en veelvoorkomende problemen.

> Taal: de interface is deels Nederlands, deels Engels. Deze handleiding
> volgt de labels zoals ze in de app staan.

## Inhoud

1. [Wat doet Tenbio?](#1-wat-doet-tenbio)
2. [Systeemeisen](#2-systeemeisen)
3. [Installatie](#3-installatie)
4. [Starten en stoppen](#4-starten-en-stoppen)
5. [GPU versus CPU-only](#5-gpu-versus-cpu-only)
6. [De interface](#6-de-interface)
7. [Functies per tab](#7-functies-per-tab)
8. [Voorbeeldworkflows](#8-voorbeeldworkflows)
9. [API-referentie](#9-api-referentie)
10. [Architectuur en services](#10-architectuur-en-services)
11. [Problemen oplossen](#11-problemen-oplossen)
12. [Woordenlijst](#12-woordenlijst)

---

## 1. Wat doet Tenbio?

Tenbio overbrugt de kloof tussen *"ik heb een doel"* en *"ik heb een bouwbaar
genetisch construct"*. Je beschrijft een doel in vrije tekst (bijv. *"Maak een
organisme dat ammoniak afbreekt naar N₂"*); een lokale LLM (Gemma) vertaalt dat
naar een gestructureerde intentie, KEGG en UniProt gronden die intentie, een
retrosynthese stelt een kandidaat-pathway voor in het gekozen gastorganisme,
Flux Balance Analysis schat de haalbaarheid, en een visuele Pathway Designer
levert een construct met export naar SBOL3/GenBank voor het lab. Daarnaast kun
je eiwitstructuren in 3D voorspellen en bekijken, en met de Science Radar
actueel onderzoek volgen.

---

## 2. Systeemeisen

- **Docker** (Engine ≥ 24) met de v2 `docker compose`-plugin, en je gebruiker in
  de `docker`-groep.
- **~10 GB vrije schijfruimte** voor images + model-caches. De eerste AI
  Designer-run pulled het Gemma-model (~5 GB) naar het `ollama-models`-volume.
- **Voor AI Designer + 3D-structuurvoorspelling**: een NVIDIA-GPU, de
  proprietary driver, en de
  [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/install-guide.html).
- Zonder GPU draai je frontend + api en werkt alles **behalve** de AI Designer
  en 3D-structuurvoorspelling.

---

## 3. Installatie

De repo bevat een geleide installer die de host controleert en de juiste images
bouwt, zodat de eerste start snel is.

```bash
./install.sh            # detecteer GPU automatisch, bouw de juiste images
./install.sh --cpu      # CPU-only setup (frontend + api)
./install.sh --gpu      # forceer volledige GPU-setup (alle services)
./install.sh --no-build # alleen preflight-checks, niets bouwen
./install.sh --yes      # non-interactief (ja op alle prompts)
./install.sh --help
```

De installer controleert: `docker`, `git`, `curl`, de compose-plugin, of de
docker-daemon bereikbaar is (met een hint over de `docker`-groep), GPU +
NVIDIA Container Toolkit (kiest GPU- of CPU-modus), vrije schijfruimte (~10 GB)
en de aanwezigheid van `docker-compose.yml`. Daarna bouwt hij de images (in
GPU-modus pull't hij ook `ollama/ollama:latest`). De installer is idempotent en
verwijdert niets — je kunt hem opnieuw draaien.

---

## 4. Starten en stoppen

Alles draait onder `docker compose` via de helper `./start.sh`:

| Commando | Wat het doet |
|---|---|
| `./start.sh up` | Volledige stack op de voorgrond (Ctrl-C stopt). |
| `./start.sh up -d` | Volledige stack op de achtergrond. |
| `./start.sh up-cpu` | Alleen `frontend` + `api` (geen GPU). |
| `./start.sh status` (of `ps`) | Containerstatus + HTTP-healthcheck per service. |
| `./start.sh logs [service]` | Logs volgen (default: alle). |
| `./start.sh build` | Service-images herbouwen. |
| `./start.sh test` | pytest voor api + llm-service. |
| `./start.sh shell <service>` | Shell in een draaiende container. |
| `./start.sh down` | Alles stoppen (volumes blijven behouden). |
| `./start.sh down -v` | Ook volumes wissen (wist `parts.db`, caches, outputs; vraagt bevestiging). |
| `./start.sh help` | Volledige lijst. |

Voordat `up` draait, controleert het script of de poorten (3000, 8000, 8001,
8002, 8003, 11434) vrij zijn. Sla die check over met `-f`/`--force`.

Na `./start.sh up -d` open je **http://localhost:3000**. De eerste start duurt
enkele minuten (image-builds + Gemma-pull); daarna is het seconden.

---

## 5. GPU versus CPU-only

| Tab / functie | Werkt zonder GPU? |
|---|---|
| Parts Library | ✅ |
| Search Databases (KEGG/UniProt/iGEM) | ✅ |
| Pathway Designer (canvas, KEGG-import, export, simulate) | ✅ |
| Codon Optimizer | ✅ |
| Science Radar (zonder clustering) | ✅ (de LLM-clustering vereist wel de GPU-service; anders platte lijst) |
| **AI Designer** (goal parsing via Gemma) | ❌ vereist GPU |
| **3D Structure** (Protenix/ESMFold) | ❌ vereist GPU |

Zonder GPU geven de AI Designer- en 3D-tabs een 503 — dat is verwacht gedrag.

---

## 6. De interface

- **Header** met titel en een **thema-toggle** (licht/donker), opgeslagen in je
  browser.
- **Sticky tabbalk** met zeven tabs (zie hieronder). De actieve tab is
  gemarkeerd; een korte hint per tab staat boven de inhoud.
- **Cross-tab handoffs**: de AI Designer stuurt geselecteerde genen naar de
  Pathway Designer; vanuit Parts Library, Search en AI Designer kun je een
  eiwitsequentie doorsturen naar de 3D Structure-tab.

De zeven tabs: **Parts Library · Search Databases · AI Designer · Pathway
Designer · Codon Optimizer · 3D Structure · Science Radar**.

---

## 7. Functies per tab

### 7.1 Parts Library

Beheer je lokale genetische onderdelen (parts).

- **Filteren** op vrije zoektekst, **type** en **organisme**.
- **CRUD** via een formulier-modal met velden:
  - **Part Name** (verplicht, max 50 tekens, bijv. `BBa_J23100`)
  - **Part Type** (verplicht): `promoter`, `rbs`, `terminator`, `gene`
  - **Description**
  - **DNA Sequence** (verplicht; alleen A/T/G/C, live gefilterd naar hoofdletters, met bp-teller)
  - **Organism** (optioneel: `ecoli` / `yeast`)
  - **Source** (vrij, bijv. "iGEM", "custom", "literature")
- Per part: **detailweergave**, en een **predict structure**-actie die je naar de
  3D Structure-tab brengt.

### 7.2 Search Databases

Doorzoek meerdere bronnen vanuit één zoekveld (debounced, 300 ms). Bron-tabs:

- **Local Parts** — je eigen library.
- **KEGG** — pathways én enzymen parallel; klikbare kaarten met externe
  KEGG-links en EC-nummers.
- **UniProt** — eiwitten met accession, organisme en lengte; per eiwit een
  **Predict Structure**-knop (naar de 3D-tab).
- **iGEM** — populaire BioBricks; per part een **Import**-knop naar je library.

### 7.3 AI Designer

Van natuurlijke-taal-doel naar kandidaat-pathway.

- **Doel** invoeren ("Wat wil je bouwen?", min. 3 tekens) of een van de vijf
  **voorbeeldqueries** aanklikken.
- Opties:
  - **Host (KEGG-code)**: `eco` (E. coli), `sce` (S. cerevisiae), `bsu`
    (B. subtilis), `syn` (Synechocystis PCC 6803), `ppa` (P. pastoris).
  - **BFS-diepte** 0–4 (0 = directe producenten van de target … 4 = vier
    reactiestappen terug).
  - **KEGG-pathway erbij ophalen** (materialize).
- Knop **Parse goal**: Gemma parset je doel naar een `DesignIntent`.
- Resultaat:
  - **IntentCard** — de intentie, het gebruikte model, aantal KEGG/UniProt-kandidaten.
  - **FBACard** — FBA-haalbaarheid (indien beschikbaar).
  - **PathwayResult** — reacties gegroepeerd per BFS-diepte (kleurgecodeerd),
    met EC-nummers, reactievergelijking, KEGG-link en kandidaatgenen. Per reactie
    een **select**-checkbox (diepte 0 met genen is voorgeselecteerd).
- Acties in het resultaat:
  - **Use this design (n genes)** — stuur de geselecteerde genen als parts naar
    de Pathway Designer.
  - **3D** (per gen) — haalt de aminozuursequentie uit KEGG en opent een
    **inline 3D-preview** (modal).
  - **Bekijk alle eiwitten in 3D** — opent een **galerij** die alle enzymen van
    het ontwerp voorspelt en toont; vink er twee aan om ze **naast elkaar te
    vergelijken**.
- **ChatPanel** — stel vragen over de intentie; het antwoord streamt token voor
  token via de LLM.

### 7.4 Pathway Designer

Bouw en exporteer een construct op een canvas.

- **Zijbalk "Parts Library"**: filter op type (All/Promoters/RBS/Genes/
  Terminators), **Import from KEGG**, en sleepbare part-kaarten. Ontvangt ook
  parts uit de AI Designer.
- **Canvas**: sleep parts in volgorde (hint: **Promoter → RBS → Gene →
  Terminator**); toont aantal parts en totale bp; herorden of verwijder parts;
  **Clear** om leeg te maken.
- **Import from KEGG** (modal): zoek op **enzyme** of **pathway** (met
  organisme), selecteer genen, en importeer in batch (met voortgangsteller).
- **Export**:
  - *Sequence Formats*: **Download FASTA**, **Download GenBank** (met features/
    labels), **Copy Sequence**.
  - *Standards (SBOL3)*: kies **JSON-LD** of **RDF/XML** en **Download SBOL3**.
  - *Lab Automation*: **Plate Map CSV** (96-well) en **Assembly Worklist CSV**.
- **Simulate**: opent het **SimulationPanel** (FBA) — kies chassis, objective
  **biomass** of **target** (met o.a. `EX_etoh_e`, `EX_succ_e`, `EX_ac_e`,
  `EX_lac__D_e`, `EX_nh4_e`), knockouts, carbon source en uptake.
- **Verify Sequence**: upload een sequencing-bestand (`.fastq/.fq/.ab1/.abi`) →
  read-info + gemiddelde kwaliteit + alignment tegen het pathway (overall
  similarity, coverage, per-part similarity met kleurcodering).

### 7.5 Codon Optimizer

Optimaliseer codongebruik voor een gastorganisme.

- **Invoertype**: **Protein Sequence** of **DNA Sequence** (met live teller).
- **Target Organism**: **E. coli** of **S. cerevisiae (Yeast)**.
- **Optimize Codons** — en bij DNA-invoer ook **Translate to Protein**.
- Resultaat: lengte (bp), eiwit (aa), **GC Content (%)**, aantal gewijzigde/
  ongewijzigde codons; geoptimaliseerd DNA met **Copy** en **Download FASTA**.

### 7.6 3D Structure

Voorspel en bekijk 3D-biomolecuulstructuren (Protenix = AlphaFold 3-reproductie,
of ESMFold).

**Invoer**

- **Prediction Name**.
- **Ketens toevoegen** (ChainInput): type **protein / dna / rna / ligand / ion**
  (ligand als naam of SMILES, bijv. ATP/NAG; ion uit een lijst; sequenties met
  copies-teller). Meerdere ketens = complexen.
- **Model**-select met params (M), speed-tier (Fast/Medium/Slow), feature-tags
  (MSA, Template, RNA MSA, ESM, ISM, Constraints) en een **Preload**-knop (laadt
  het model in GPU-geheugen). Default: `protenix_base_default_v1.0.0`.
- **Samples** (1–20, default 5). **Predict Structure** dient de job in; de status
  wordt elke 5 s gepolld (queued/running/completed/failed).
- **Confidence**: pLDDT, pTM, ipTM, Ranking Score.

**De 3D-viewer**

- **Weergaven**: Cartoon, Surface, Stick, Ball & Stick, Spheres, Wire.
- **Kleurmodi**: Confidence (pLDDT), Rainbow (N→C), By chain, Structure
  (secundaire structuur), Element — met een legenda die meebeweegt.
- **Controls**: Spin (auto-draaien), achtergrond Licht/Donker, Reset camera,
  **PNG** (screenshot), **Full** (fullscreen), **CIF**-download.
- **Interactie**: hover in 3D toont een label (residu + pLDDT); een
  **sequentiestrook** onder de viewer laat je residuen aanwijzen (hover =
  markeer in 3D, klik = zoom).
- **Info-balk**: aantal ketens/residuen/atomen.
- **Prestatie**: identieke voorspellingen worden hergebruikt (cache in de
  frontend-sessie én in de backend), zodat je niet nodeloos de GPU belast.

### 7.7 Science Radar

Verzamelt het actuele onderzoek en nieuws over jouw onderwerpen.

- **Onderwerpen**: begin met de **Tenbio-standaard** (synbio + de "dream apps"),
  voeg **eigen zoektermen** toe of verwijder ze; opgeslagen in je browser. Knop
  **Herstel Tenbio-standaard**.
- **Bronnen** (aan/uit): **PubMed**, **Preprints (bioRxiv/medRxiv)**, **arXiv
  q-bio**, **Wetenschapsnieuws (RSS)**.
- **Periode**: laatste 7/14/30/90 dagen (default 14).
- **Samenvatten + clusteren (Gemma)**: aan → thema-clusters met een korte "wat
  is er nieuw"; uit (of LLM niet beschikbaar) → een platte lijst.
- **Ververs radar** haalt alles op. Per item zie je een bron-badge
  (paper/preprint/news), datum, auteurs, samenvatting en een externe link. Elke
  bron faalt zacht: een trage of stukke bron blokkeert de rest niet.

---

## 8. Voorbeeldworkflows

### Van doel naar construct

1. **AI Designer** → typ een doel (bijv. *"Maak een organisme dat uit mest de
   ammoniak haalt en omzet naar N2"*), kies host `eco`, BFS-diepte 2, en klik
   **Parse goal**.
2. Bekijk de **IntentCard** en **FBACard**; selecteer in **PathwayResult** de
   reacties die je wilt.
3. Klik **3D** bij een enzym voor een snelle structuur-preview, of **Bekijk alle
   eiwitten in 3D** voor de hele set.
4. Klik **Use this design** → je genen verschijnen in de **Pathway Designer**.
5. Sleep promotor/RBS/terminator eromheen, controleer de bp-teller, en klik
   **Simulate** voor een FBA.
6. **Export** naar GenBank of SBOL3 voor het lab.

### Een eiwit in 3D bekijken

1. Zoek in **Search Databases → UniProt** een eiwit en klik **Predict
   Structure** (of gebruik de 3D-knop in de AI Designer).
2. In de **3D Structure**-tab kies je een model, eventueel **Preload**, en
   **Predict Structure**.
3. Speel met weergaven en kleurmodi; hover over residuen; exporteer een **PNG**.

### Op de hoogte blijven

1. Open **Science Radar**, houd de Tenbio-standaardonderwerpen aan of voeg je
   eigen keywords toe.
2. Kies bronnen en periode, zet **Samenvatten + clusteren** aan, en klik
   **Ververs radar**.

---

## 9. API-referentie

Alle endpoints hebben prefix `/api/v1`. De frontend praat met de `api`-service
(poort 8000).

**Parts** (`/parts`): `GET /`, `GET /{id}`, `POST /`, `PUT /{id}`,
`DELETE /{id}`, `GET /{id}/papers`.

**Optimize** (`/optimize`): `POST /protein`, `POST /dna`, `POST /translate`.

**iGEM** (`/igem`): `GET /part/{name}`, `GET /search`, `GET /popular`,
`POST /import/{name}`, `POST /import-batch`.

**KEGG** (`/kegg`): `GET /pathways/search`, `GET /pathways/{id}`,
`GET /pathways/{id}/genes`, `GET /enzymes/search`, `GET /enzymes/{ec}`,
`GET /enzymes/{ec}/genes`, `GET /genes/{gene_id}` (met `include_sequence` en
`seq_type=ntseq|aaseq`).

**UniProt** (`/uniprot`): `GET /search`, `GET /protein/{acc}`,
`GET /protein/{acc}/sequence`, `GET /protein/{acc}/features`,
`GET /enzymes/ec/{ec}`, `GET /common/{name}`.

**Structure** (`/structure`): `POST /predict`, `GET /jobs`, `GET /jobs/{id}`,
`GET /jobs/{id}/structure`, `GET /models`, `POST /preload`.

**Export** (`/export`): `POST /sbol3`.

**Sequencing** (`/import`): `POST /sequencing`.

**Pathways** (`/pathways`): `GET /`, `GET /{id}`, `POST /`, `PUT /{id}`,
`DELETE /{id}`, `GET /{id}/export/genbank`, `GET /{id}/export/fasta`.

**Primers** (`/primers`): `POST /gibson`, `POST /gibson/from-pathway`.

**Design** (`/design`): `POST /from-compound`, `POST /from-goal`,
`POST /chat/stream` (SSE).

**Simulate** (`/simulate`): `GET /chassis`, `POST /fba`.

**Science Radar** (`/feed`): `GET /defaults`, `POST /` (body: `topics`,
`sources`, `days`, `summarize`).

De interactieve API-documentatie staat op **http://localhost:8000/docs**.

---

## 10. Architectuur en services

| Service | Poort | Rol |
|---|---|---|
| `frontend` | 3000 | React + Vite dev-server |
| `api` | 8000 | FastAPI + SQLite (`parts.db`), alle REST-endpoints; proxy naar de GPU-services |
| `protenix` | 8001 | AlphaFold 3-reproductie (structuur), GPU |
| `esm` | 8002 | ESMFold (structuur), GPU |
| `llm` | 8003 | FastAPI-wrapper rond Ollama (goal parsing + chat) |
| `ollama` | 11434 | Ollama-server met de Gemma-gewichten, GPU |

- **LLM-model**: default `gemma4:e4b`. Overschrijf met de env-var `LLM_MODEL`
  (bijv. `gemma3:9b`, of `gemma3:4b` voor weinig VRAM). Het model wordt op de
  eerste goal-parse gepulld (~5 GB) naar het `ollama-models`-volume.
- **CPU-only** services: `api`, `frontend`. **GPU**-services: `protenix`, `esm`,
  `llm`, `ollama`.
- **Volumes**: `api-data`, `protenix-cache`, `protenix-output`, `esm-cache`,
  `esm-output`, `ollama-models`.

```
Frontend :3000 ─▶ API :8000 ─┬─▶ protenix :8001 (GPU)
                             ├─▶ esm      :8002 (GPU)
                             └─▶ llm      :8003 ─▶ ollama :11434 (GPU)
```

---

## 11. Problemen oplossen

| Symptoom | Oorzaak / oplossing |
|---|---|
| AI Designer of 3D-tab geeft **503** | Geen GPU-service actief. Draai met GPU (`./start.sh up`), niet `up-cpu`. |
| `cannot talk to the docker daemon` | Je gebruiker zit niet in de `docker`-groep: `sudo usermod -aG docker "$USER"`, dan opnieuw inloggen. |
| **Poortconflict** bij `up` | Een poort (3000/8000/8001/8002/8003/11434) is bezet. `./start.sh status`, stop de conflicthouder, of gebruik `-f`. |
| Eerste AI-run hangt lang | Gemma (~5 GB) wordt gepulld. Volg `./start.sh logs llm` / `logs ollama`. |
| Science Radar toont **platte lijst** i.p.v. clusters | De LLM-service is niet bereikbaar; de aggregator valt terug op een platte lijst. Start de GPU-services of zet clustering uit. |
| Science Radar: **geen items** | Verruim de periode, controleer je onderwerpen, of een bron is tijdelijk onbereikbaar (elke bron faalt zacht). |
| 3D-viewer: *"3Dmol.js kon niet geladen worden"* | De 3Dmol-CDN-`<script>` in `index.html` kon niet laden (netwerk/CSP). |
| Alles resetten | `./start.sh down -v` wist volumes (incl. `parts.db`, caches, outputs). |
| Healthcheck | `./start.sh status` toont per service een HTTP-probe. |

---

## 12. Woordenlijst

- **Genetische parts** — bouwstenen: **promoter**, **rbs** (ribosome binding
  site), **gene**, **terminator**. Canonieke volgorde: Promoter → RBS → Gene →
  Terminator.
- **Pathway** — een geordende reeks parts tot een bouwbaar construct.
  Exporteerbaar als GenBank, FASTA of SBOL3.
- **Codon-optimalisatie** — codongebruik aanpassen voor expressie in een host
  (E. coli of gist); rapporteert GC-content en gewijzigde codons.
- **FBA (Flux Balance Analysis)** — schat via cobrapy of/hoe snel een pathway kan
  draaien in een chassis. v1 gebruikt het `textbook`-model (E. coli core);
  grotere modellen (`iML1515`, `iMM904`) zijn voorbereid.
- **Host / chassis** — gastorganisme. In de AI Designer via KEGG-codes: `eco`,
  `sce`, `bsu`, `syn`, `ppa`. In Parts/Optimizer: `ecoli` / `yeast`.
- **DesignIntent** — gestructureerde weergave van een natuurlijke-taal-doel
  (target + KEGG-id, host-kandidaten), geproduceerd door Gemma.
- **BFS-retrosynthese** — reacties achterwaarts doorlopen (tot `max_depth`) om
  een pad naar de target te vinden.
- **Structuurvoorspelling** — 3D-modellen via Protenix (AlphaFold 3-repro) en
  ESMFold; confidence-metrieken pLDDT, pTM, ipTM; output als CIF.
- **SBOL3 / GenBank / FASTA** — uitwisselings- en sequentie-exportformaten.
- **Gibson Assembly-primers** — primerontwerp om fragmenten aan elkaar te zetten
  (backend-endpoint aanwezig).
- **Science Radar** — aggregatie van actueel onderzoek uit PubMed, preprints,
  arXiv q-bio en RSS, met Gemma-clustering per thema.

---

*Deze handleiding beschrijft de applicatie zoals aanwezig in de codebase. Voor
de nieuwste API-details is `http://localhost:8000/docs` altijd leidend.*
