// GET /api/health — liveness + identity, mirrors api/server.py
export const config = { runtime: "edge" };

export default function handler(): Response {
  return Response.json({
    status: "ok",
    assistant: "Avi 1.0",
    model: "Avixr-2.0",
    creator: "KV Avinash Sarma",
  });
}
