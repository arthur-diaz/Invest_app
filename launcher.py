"""
InvestApp — point d'entrée de l'exécutable portable.
Lance FastAPI sur le port 8000 et ouvre le navigateur automatiquement.
"""
import sys
import os
import time
import socket
import threading
import webbrowser

PORT = 8000
HOST = "127.0.0.1"


def _wait_for_server(timeout: float = 30.0) -> bool:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with socket.create_connection((HOST, PORT), timeout=0.5):
                return True
        except OSError:
            time.sleep(0.2)
    return False


def _open_browser():
    if _wait_for_server():
        webbrowser.open(f"http://{HOST}:{PORT}")


def main():
    # Ouvre le navigateur en arrière-plan dès que le serveur répond
    threading.Thread(target=_open_browser, daemon=True).start()

    import uvicorn
    uvicorn.run(
        "backend.app.main:app",
        host=HOST,
        port=PORT,
        loop="asyncio",
        log_level="warning",
    )


if __name__ == "__main__":
    main()
