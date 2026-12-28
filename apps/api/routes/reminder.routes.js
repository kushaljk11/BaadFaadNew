/**
 * @fileoverview Payment reminders inside the app
 *
 * Routes:
 *  GET    /                       - Reminders I got or sent (?box=received|sent&groupId=)
 *  POST   /                       - Send one now, plan one, or send my usual one (quick)
 *  GET    /options                - Ready-made messages and my preferences
 *  PUT    /preferences            - Change my preferences
 *  GET    /push                   - Public key for notifications on a device
 *  POST   /push                   - Notify this device too
 *  POST   /push/remove            - Stop notifying this device
 *  GET    /unseen                 - How many new ones, and the newest
 *  POST   /read                   - Mark as read
 *  GET    /groups/:groupId        - Who I may remind in a group
 *  PUT    /groups/:groupId/auto   - Remind people who owe me every few days
 *  PUT    /:id/reaction           - React to one I got
 *  POST   /:id/snooze             - Show it again later
 *  POST   /:id/cancel             - Take back one I planned
 *
 * @module routes/reminder.routes
 */
import express from 'express';
import { addPushDevice, cancel, dropPushDevice, list, options, overview, pushKey, react, read, savePreferences, send, setAuto, snooze, unseen } from '../controllers/reminder.controller.js';
import { validate } from '../middleware/validate.middleware.js';
import {
  groupIdParams, idParams, pushDeviceBody, pushRemoveBody, reminderAutoBody, reminderBody, reminderListQuery, reminderPreferenceBody, reminderReactionBody, reminderReadBody, reminderSnoozeBody,
} from '../validation/schemas.js';

const router = express.Router();

router.get('/', validate({ query: reminderListQuery }), list);
router.post('/', validate({ body: reminderBody }), send);
router.get('/options', options);
router.put('/preferences', validate({ body: reminderPreferenceBody }), savePreferences);
router.get('/push', pushKey);
router.post('/push', validate({ body: pushDeviceBody }), addPushDevice);
router.post('/push/remove', validate({ body: pushRemoveBody }), dropPushDevice);
router.get('/unseen', unseen);
router.post('/read', validate({ body: reminderReadBody }), read);
router.get('/groups/:groupId', validate({ params: groupIdParams }), overview);
router.put('/groups/:groupId/auto', validate({ params: groupIdParams, body: reminderAutoBody }), setAuto);
router.put('/:id/reaction', validate({ params: idParams, body: reminderReactionBody }), react);
router.post('/:id/snooze', validate({ params: idParams, body: reminderSnoozeBody }), snooze);
router.post('/:id/cancel', validate({ params: idParams }), cancel);

export default router;
