import os

from dotenv import load_dotenv

load_dotenv()


class Settings:
    DATABASE_URL: str = os.getenv("DATABASE_URL", "")
    CLIENT_URLS: list[str] = [
        url.strip() for url in os.getenv("CLIENT_URLS", "").split(",") if url.strip()
    ]


settings = Settings()
