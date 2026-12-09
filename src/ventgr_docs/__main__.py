import uvicorn


if __name__ == "__main__":
    uvicorn.run(
        "ventgr_docs.main:app",
        host="0.0.0.0",
        port=8000,
        workers=1,
        proxy_headers=False,
        server_header=False,
        access_log=False,
    )
