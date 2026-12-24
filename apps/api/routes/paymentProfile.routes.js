import express from 'express';
import { readPaymentProfile, removePaymentProfile, writePaymentProfile } from '../controllers/groupMoney.controller.js';
import { validate } from '../middleware/validate.middleware.js';
import { paymentProfileBody } from '../validation/schemas.js';

const router = express.Router();
router.get('/', readPaymentProfile);
router.put('/', validate({ body: paymentProfileBody }), writePaymentProfile);
router.delete('/', removePaymentProfile);
export default router;
