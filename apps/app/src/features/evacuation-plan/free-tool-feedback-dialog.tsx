import {
  FREE_TOOL_FEEDBACK_EMAIL_MAX_LENGTH,
  FREE_TOOL_FEEDBACK_MESSAGE_MAX_LENGTH,
  FREE_TOOL_FEEDBACK_OPTIONS,
  type FreeToolFeedbackContext,
  type FreeToolFeedbackRating,
  type FreeToolFeedbackTrigger,
  type FreeToolId,
  recordFreeToolFeedbackCooldown,
  submitFreeToolFeedback,
} from '@ssm-usor/contracts/free-tool-feedback';
import { Button } from '@ssm-usor/ui/components/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@ssm-usor/ui/components/dialog';
import { Input } from '@ssm-usor/ui/components/input';
import { Label } from '@ssm-usor/ui/components/label';
import { Textarea } from '@ssm-usor/ui/components/textarea';
import { cn } from '@ssm-usor/ui/lib/utils';
import { CheckCircle2 } from 'lucide-react';
import { type FormEvent, useId, useRef, useState } from 'react';

export interface FreeToolFeedbackDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tool: FreeToolId;
  toolNameRo: string;
  trigger: FreeToolFeedbackTrigger;
  action?: string;
  context?: FreeToolFeedbackContext;
}

type SubmitState = 'idle' | 'submitting' | 'submitted' | 'error';

export function FreeToolFeedbackDialog({
  open,
  onOpenChange,
  tool,
  toolNameRo,
  trigger,
  action,
  context,
}: FreeToolFeedbackDialogProps) {
  const [rating, setRating] = useState<FreeToolFeedbackRating | null>(null);
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [submitState, setSubmitState] = useState<SubmitState>('idle');
  const sessionIdRef = useRef(0);
  const ratingLabelId = useId();
  const messageId = useId();
  const emailId = useId();

  function resetForm() {
    sessionIdRef.current += 1;
    setRating(null);
    setMessage('');
    setEmail('');
    setSubmitState('idle');
  }

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      if (trigger === 'post_export' && submitState !== 'submitted') {
        recordFreeToolFeedbackCooldown(tool, 'dismissed');
      }
      resetForm();
    }
    onOpenChange(nextOpen);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!rating || submitState === 'submitting') return;

    const activeSession = sessionIdRef.current;
    setSubmitState('submitting');
    const result = await submitFreeToolFeedback(
      {
        tool,
        rating,
        trigger,
        action,
        message,
        email,
        pagePath: typeof window !== 'undefined' ? window.location.pathname : undefined,
        context,
      },
      { token: import.meta.env.VITE_POSTHOG_PROJECT_TOKEN }
    );

    if (activeSession !== sessionIdRef.current) return;
    if (result.ok) {
      recordFreeToolFeedbackCooldown(tool, 'submitted');
      setSubmitState('submitted');
    } else {
      setSubmitState('error');
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent data-testid="free-tool-feedback-dialog" className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {trigger === 'post_export' ? 'Cum ți s-a părut instrumentul?' : 'Trimite feedback'}
          </DialogTitle>
          <DialogDescription>
            Spune-ne pe scurt cum a mers {toolNameRo}. Trimitem doar răspunsul tău, fără datele
            planului.
          </DialogDescription>
        </DialogHeader>

        {submitState === 'submitted' ? (
          <>
            <DialogBody className="py-5">
              <div
                role="status"
                data-testid="free-tool-feedback-success"
                className="flex items-start gap-3 rounded-lg border border-border bg-secondary/40 p-3.5 text-sm text-foreground"
              >
                <CheckCircle2
                  className="mt-0.5 size-5 shrink-0 text-success-foreground"
                  aria-hidden="true"
                />
                <p>Mulțumim! Feedbackul tău ne ajută să îmbunătățim instrumentul.</p>
              </div>
            </DialogBody>
            <DialogFooter>
              <Button type="button" autoFocus onClick={() => handleOpenChange(false)}>
                Închide
              </Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={handleSubmit}>
            <DialogBody className="space-y-4">
              <div className="space-y-2">
                <span id={ratingLabelId} className="text-xs font-medium text-foreground">
                  Evaluare rapidă
                </span>
                <div role="group" aria-labelledby={ratingLabelId} className="grid gap-2">
                  {FREE_TOOL_FEEDBACK_OPTIONS.map((option) => {
                    const selected = rating === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={selected}
                        data-testid={`free-tool-feedback-rating-${option.value}`}
                        onClick={() => {
                          setRating(option.value);
                          if (submitState === 'error') setSubmitState('idle');
                        }}
                        className={cn(
                          'flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          selected
                            ? 'border-primary bg-primary/10 text-foreground'
                            : 'border-border bg-card text-foreground hover:bg-secondary/60'
                        )}
                      >
                        <span>{option.label}</span>
                        <span
                          aria-hidden="true"
                          className={cn(
                            'size-4 rounded-full border-2',
                            selected
                              ? 'border-primary bg-primary shadow-[inset_0_0_0_2px_var(--card)]'
                              : 'border-muted-foreground/40'
                          )}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={messageId}>Ce ar putea fi mai bun? (opțional)</Label>
                <Textarea
                  id={messageId}
                  data-testid="free-tool-feedback-message"
                  rows={3}
                  maxLength={FREE_TOOL_FEEDBACK_MESSAGE_MAX_LENGTH}
                  placeholder="De exemplu: forme de încăperi, simboluri, export PDF…"
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={emailId}>Email, dacă vrei un răspuns (opțional)</Label>
                <Input
                  id={emailId}
                  data-testid="free-tool-feedback-email"
                  type="email"
                  autoComplete="email"
                  maxLength={FREE_TOOL_FEEDBACK_EMAIL_MAX_LENGTH}
                  placeholder="nume@exemplu.ro"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </div>

              {submitState === 'error' && (
                <p
                  role="alert"
                  data-testid="free-tool-feedback-error"
                  className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                >
                  Nu am putut trimite feedbackul acum. Ne poți scrie direct la{' '}
                  <a href="mailto:contact@ssmusor.ro" className="font-medium underline">
                    contact@ssmusor.ro
                  </a>
                  .
                </p>
              )}
            </DialogBody>

            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => handleOpenChange(false)}>
                Nu acum
              </Button>
              <Button
                type="submit"
                data-testid="free-tool-feedback-submit"
                disabled={!rating || submitState === 'submitting'}
              >
                {submitState === 'submitting' ? 'Se trimite…' : 'Trimite feedback'}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
