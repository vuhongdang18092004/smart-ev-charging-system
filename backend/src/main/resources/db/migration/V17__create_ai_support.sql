CREATE TABLE ai_conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id),
    title VARCHAR(255) NOT NULL,
    auto_title BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ
);

CREATE INDEX idx_ai_conversations_user ON ai_conversations(user_id, updated_at DESC, id DESC)
    WHERE deleted_at IS NULL;

CREATE TABLE ai_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
    sequence_no BIGINT GENERATED ALWAYS AS IDENTITY,
    role VARCHAR(10) NOT NULL CHECK (role IN ('USER', 'ASSISTANT')),
    content TEXT NOT NULL DEFAULT '',
    metadata JSONB,
    input_type VARCHAR(10) CHECK (input_type IN ('TEXT', 'VOICE')),
    status VARCHAR(12) NOT NULL CHECK (status IN ('PENDING', 'PROCESSING', 'COMPLETED', 'CANCELLED', 'FAILED')),
    reply_to_message_id UUID,
    client_request_id UUID,
    generation_deadline TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at TIMESTAMPTZ,
    UNIQUE (conversation_id, id),
    UNIQUE (conversation_id, sequence_no),
    FOREIGN KEY (conversation_id, reply_to_message_id) REFERENCES ai_messages(conversation_id, id),
    CHECK ((role = 'USER' AND status = 'COMPLETED' AND input_type IS NOT NULL
                AND client_request_id IS NOT NULL AND reply_to_message_id IS NULL AND generation_deadline IS NULL)
        OR (role = 'ASSISTANT' AND input_type IS NULL AND client_request_id IS NULL
                AND reply_to_message_id IS NOT NULL AND generation_deadline IS NOT NULL)),
    CHECK ((completed_at IS NOT NULL) = (status IN ('COMPLETED', 'CANCELLED', 'FAILED'))),
    CHECK (metadata IS NULL OR jsonb_typeof(metadata) = 'object')
);

CREATE UNIQUE INDEX uq_ai_message_client_request ON ai_messages(conversation_id, client_request_id)
    WHERE client_request_id IS NOT NULL;
CREATE UNIQUE INDEX uq_ai_message_active ON ai_messages(conversation_id)
    WHERE status IN ('PENDING', 'PROCESSING');
CREATE INDEX idx_ai_message_replies ON ai_messages(conversation_id, reply_to_message_id, sequence_no);
CREATE INDEX idx_ai_message_deadline ON ai_messages(generation_deadline)
    WHERE status IN ('PENDING', 'PROCESSING');
