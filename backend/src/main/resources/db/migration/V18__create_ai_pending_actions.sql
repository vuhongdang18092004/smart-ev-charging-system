CREATE TABLE ai_pending_actions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id),
    conversation_id UUID NOT NULL REFERENCES ai_conversations(id),
    assistant_message_id UUID NOT NULL UNIQUE,
    action_type VARCHAR(32) NOT NULL CHECK (action_type IN ('ADD_FAVORITE','REMOVE_FAVORITE','ADD_VEHICLE','UPDATE_VEHICLE','DELETE_VEHICLE','DELETE_TRIP')),
    action_payload JSONB NOT NULL CHECK (jsonb_typeof(action_payload) = 'object'),
    action_summary TEXT NOT NULL,
    status VARCHAR(24) NOT NULL CHECK (status IN ('PENDING_CONFIRMATION','COMPLETED','REJECTED','CANCELLED','EXPIRED','FAILED')),
    execution_result JSONB,
    failure_code VARCHAR(100),
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    expires_at TIMESTAMPTZ NOT NULL,
    confirmed_at TIMESTAMPTZ,
    executed_at TIMESTAMPTZ,
    rejected_at TIMESTAMPTZ,
    FOREIGN KEY (conversation_id, assistant_message_id) REFERENCES ai_messages(conversation_id,id),
    CHECK (expires_at > created_at),
    CHECK ((status = 'COMPLETED') = (execution_result IS NOT NULL AND executed_at IS NOT NULL))
);
CREATE UNIQUE INDEX uq_ai_pending_conversation ON ai_pending_actions(conversation_id) WHERE status='PENDING_CONFIRMATION';
CREATE INDEX idx_ai_actions_owner ON ai_pending_actions(user_id, created_at DESC);
