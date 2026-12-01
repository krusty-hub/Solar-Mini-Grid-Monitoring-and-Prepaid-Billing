broker: mosquitto -c .local/mosquitto.conf
api: .venv/bin/python -m uvicorn grid.api:app --host 127.0.0.1 --port 8000
simulator: .venv/bin/python -m grid.simulator
web: npm --prefix frontend run dev
