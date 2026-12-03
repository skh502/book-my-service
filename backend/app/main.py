from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.core.exceptions import register_exception_handlers
from app.core.logging import setup_logging
from app.routers import api_router

setup_logging()

app = FastAPI(title="Book My Service API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CLIENT_URLS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

register_exception_handlers(app)
app.include_router(api_router)


@app.get("/")
def root():
    return {"message": "Book My Service API is running"}


@app.get("/health")
def health_check():
    return {"status": "healthy"}
