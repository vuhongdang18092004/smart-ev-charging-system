import { z } from 'zod';

export const confirmationAction = z.object({
  type:z.literal('CONFIRM_MUTATION'),payload:z.object({confirmation_id:z.uuid()}).strict(),
});
const statusSchema=z.enum(['PENDING_CONFIRMATION','COMPLETED','FAILED','REJECTED','CANCELLED','EXPIRED']);
const actionSchema=z.object({
  id:z.uuid(), operation:z.enum(['ADD_FAVORITE','REMOVE_FAVORITE','ADD_VEHICLE','UPDATE_VEHICLE','DELETE_VEHICLE','DELETE_TRIP']),
  summary:z.string(),status:statusSchema,expires_at:z.string(),
});
export const confirmationEnvelope=z.object({success:z.literal(true),data:actionSchema});
