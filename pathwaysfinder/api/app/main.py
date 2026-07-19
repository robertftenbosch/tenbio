from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.database import engine, Base
from app.models import parts as _parts_model  # noqa: F401  (register with Base.metadata)
from app.models import pathway as _pathway_model  # noqa: F401  (register with Base.metadata)
from app.models import prediction_job as _prediction_job_model  # noqa: F401  (register with Base.metadata)
from app.routes import parts, optimize, igem, kegg, uniprot, structure, export, sequencing, pathway, primers, design, simulate, feed
from seed_data import seed_database

# Create database tables
Base.metadata.create_all(bind=engine)

# Seed database with initial parts if empty
seed_database()

app = FastAPI(
    title="Tenbio Pathways API",
    description="""
API for genetic parts and metabolic pathway design.

## Features

- **Parts Library**: Create, read, update, delete genetic parts (promoters, RBS, terminators, genes)
- **Codon Optimization**: Optimize DNA sequences for host organisms
- **iGEM Registry**: Search and import BioBrick parts from iGEM
- **KEGG Pathways**: Search metabolic pathways and enzymes
- **UniProt Proteins**: Search protein sequences and annotations
- **Structure Prediction**: 3D structure prediction via Protenix (AlphaFold 3)
- **SBOL3 Export**: Export pathway designs in SBOL3 format (JSON-LD / RDF/XML)
- **Sequencing Import**: Parse FASTQ/AB1 files and align against pathway designs

## External API Integration

- iGEM Registry (parts.igem.org)
- KEGG Database (kegg.jp)
- UniProt (uniprot.org)
- PubMed (ncbi.nlm.nih.gov)
""",
    version="0.2.0",
)

# CORS configuration for frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include routers
app.include_router(parts.router)
app.include_router(optimize.router)
app.include_router(igem.router)
app.include_router(kegg.router)
app.include_router(uniprot.router)
app.include_router(structure.router)
app.include_router(export.router)
app.include_router(sequencing.router)
app.include_router(pathway.router)
app.include_router(primers.router)
app.include_router(design.router)
app.include_router(simulate.router)
app.include_router(feed.router)


@app.get("/health")
def health_check():
    return {"status": "healthy"}
