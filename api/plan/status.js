// api/plan/status.js
// Plan Status Polling Endpoint
// Allows the frontend to recover a completed plan if the SSE stream was interrupted.
// Reads from Vercel KV where generate-full-plan.js persists run status.
//
// PERSISTENCE FIX: Added 'running_detached' as a recognised status.
// This distinguishes "still running, client disconnected" from "stuck".

const { createClient } = require('@vercel/kv');

const kv = createClient({
    url: process.env.UPSTASH_REDIS_REST_URL,
    token: process.env.UPSTASH_REDIS_REST_TOKEN,
});

// Vercel stops a run after 5 minutes without a word, which leaves it marked as running
const LONGEST_RUN_MS = 1000 * 60 * 5.5;
const isCutOff = ({ status, startedAt, updatedAt }) => /^running/.test(status) && Date.now() - Date.parse(startedAt || updatedAt) > LONGEST_RUN_MS;

let kvReady = !!(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);

module.exports = async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }

    if (req.method !== 'GET') {
        return res.status(405).json({
            error: 'Method not allowed',
            message: 'Only GET requests are supported'
        });
    }

    const runId = req.query.runId;

    if (!runId || typeof runId !== 'string' || runId.length < 10) {
        return res.status(400).json({
            error: 'Invalid runId',
            message: 'A valid runId query parameter is required'
        });
    }

    if (!kvReady) {
        return res.status(503).json({
            error: 'Storage unavailable',
            message: 'KV store is not configured',
            status: 'unknown'
        });
    }

    try {
        const key = `cheffy:run:${runId}`;
        const raw = await kv.get(key);

        if (!raw) {
            return res.status(200).json({
                status: 'unknown',
                message: 'No record found for this run ID. It may have expired or never existed.'
            });
        }

        const record = typeof raw === 'string' ? JSON.parse(raw) : raw;

        if (isCutOff(record)) {
            return res.status(200).json({
                status: 'failed',
                payload: { error: 'Your plan took too long to make and was stopped. Please try again.', code: 'TIMED_OUT' },
                updatedAt: record.updatedAt
            });
        }

        switch (record.status) {
            case 'complete':
                return res.status(200).json({
                    status: 'complete',
                    payload: record.payload,
                    updatedAt: record.updatedAt
                });

            case 'failed':
                return res.status(200).json({
                    status: 'failed',
                    payload: record.payload,
                    updatedAt: record.updatedAt
                });

            case 'running':
                return res.status(200).json({
                    status: 'running',
                    lastPhase: record.lastPhase,
                    updatedAt: record.updatedAt
                });

            // ── PERSISTENCE FIX: recognise 'running_detached' ──
            // The backend sets this when the client disconnects mid-generation
            // but the pipeline is still executing.  The poller should treat
            // this identically to 'running' (keep polling).
            case 'running_detached':
                return res.status(200).json({
                    status: 'running',          // normalise to 'running' for the frontend
                    detached: true,             // optional hint that the client disconnected
                    lastPhase: record.lastPhase,
                    updatedAt: record.updatedAt
                });

            default:
                return res.status(200).json({
                    status: record.status || 'unknown',
                    updatedAt: record.updatedAt
                });
        }
    } catch (error) {
        console.error('[PLAN_STATUS] Error:', error);
        return res.status(500).json({
            error: 'Internal server error',
            message: error.message || 'Failed to retrieve plan status'
        });
    }
};