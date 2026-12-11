import asyncio
import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from contextlib import asynccontextmanager

from backend.database import init_db
from backend.simulator import force_machine_background_loop
from backend.routers import users_router, inventory_router, labels_router, qc_router

@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    task = asyncio.create_task(force_machine_background_loop())
    yield
    task.cancel()

app = FastAPI(title="NISSEI WMS & QC Enterprise System", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Gắn các Router chức năng chính
app.include_router(users_router.router)
from .routers import packages_router
app.include_router(packages_router.router)
app.include_router(inventory_router.router)
app.include_router(labels_router.router)
app.include_router(qc_router.router)

FRONTEND_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "frontend")
app.mount("/static", StaticFiles(directory=FRONTEND_DIR), name="static")

@app.get("/")
def serve_spa():
    return FileResponse(os.path.join(FRONTEND_DIR, "index.html"))
