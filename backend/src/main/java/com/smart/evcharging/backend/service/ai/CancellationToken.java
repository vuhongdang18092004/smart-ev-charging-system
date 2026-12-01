package com.smart.evcharging.backend.service.ai;

import java.util.concurrent.CancellationException;

public final class CancellationToken {
    private boolean cancelled;
    private Runnable closeStream;

    public synchronized void onCancel(Runnable close) {
        if (cancelled) close.run();
        else closeStream = close;
    }

    public synchronized void clear() {
        closeStream = null;
    }

    public synchronized void check() {
        if (cancelled || Thread.currentThread().isInterrupted()) throw new CancellationException();
    }

    public void cancel() {
        Runnable close;
        synchronized (this) {
            cancelled = true;
            close = closeStream;
            closeStream = null;
        }
        if (close != null) close.run();
    }
}
