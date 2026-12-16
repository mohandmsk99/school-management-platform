from fastapi import FastAPI
from fastapi.responses import JSONResponse

app = FastAPI(title="School Management Platform API", version="0.1.0")


@app.get("/health/live", include_in_schema=False)
async def liveness() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/health/ready", include_in_schema=False)
async def readiness() -> JSONResponse:
    return JSONResponse(
        status_code=503,
        content={
            "status": "not_ready",
            "checks": {"database": "not_configured"},
        },
    )
