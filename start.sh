#!/usr/bin/env bash
# Start both backend and frontend dev servers

ROOT="$(cd "$(dirname "$0")" && pwd)"

echo "=== Pipecat VoiceBot Platform ==="
echo "Starting backend on :8000 and frontend on :3000"

# Install backend deps if needed
if ! python3 -c "import pipecat" 2>/dev/null; then
  echo "Installing backend dependencies..."
  pip3 install -r "$ROOT/backend/requirements.txt"
fi

# Start backend
cd "$ROOT/backend"
python3 main.py &
BACKEND_PID=$!
echo "Backend PID: $BACKEND_PID"

# Start frontend
cd "$ROOT/frontend"
npm run dev &
FRONTEND_PID=$!
echo "Frontend PID: $FRONTEND_PID"

echo ""
echo "  Backend:  http://localhost:8081"
echo "  Frontend: http://localhost:3000"
echo "  API Docs: http://localhost:8081/docs"
echo ""
echo "Press Ctrl+C to stop both servers"

cleanup() {
  echo "Stopping servers..."
  kill $BACKEND_PID $FRONTEND_PID 2>/dev/null
  exit 0
}
trap cleanup INT TERM

wait
