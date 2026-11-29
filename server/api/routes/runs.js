import { Router } from 'express';

const error = (res, status, code, message) => res.status(status).json({ error: { code, message } });

/** Run endpoints: thin validation over the factory facade. */
export function createRunsRouter({ factory, requireToken }) {
  const router = Router();
  router.use(requireToken);

  router.get('/', (req, res) => res.json(factory.listRuns()));

  router.get('/:id', (req, res) => {
    const run = factory.getRun(req.params.id);
    if (!run) return error(res, 404, 'not_found', 'run not found');
    return res.json(run);
  });

  router.post('/', async (req, res) => {
    const request = req.body?.request;
    if (typeof request !== 'string' || !request.trim()) {
      return error(res, 400, 'invalid_request', 'request must be a non-empty string');
    }
    const run = await factory.startRun({ request });
    return res.status(201).json(run);
  });

  router.post('/:id/answer', (req, res) => {
    const { approved, feedback } = req.body || {};
    if (typeof approved !== 'boolean' || (feedback !== undefined && typeof feedback !== 'string')) {
      return error(res, 400, 'invalid_answer', 'approved must be a boolean and feedback a string');
    }
    try {
      return res.json(factory.answerGate(req.params.id, { approved, feedback }));
    } catch (caught) {
      return error(res, 400, 'invalid_gate', caught.message);
    }
  });

  router.post('/:id/cancel', async (req, res) => res.json(await factory.cancel(req.params.id)));

  return router;
}
