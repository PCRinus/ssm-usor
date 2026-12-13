import {
  FREE_TOOL_FEEDBACK_EMAIL_MAX_LENGTH,
  FREE_TOOL_FEEDBACK_MESSAGE_MAX_LENGTH,
  FREE_TOOL_FEEDBACK_RATINGS,
  type FreeToolFeedbackContext,
  type FreeToolFeedbackRating,
  type FreeToolFeedbackTrigger,
  type FreeToolId,
  getFreeToolFeedbackMessagePrompt,
  getFreeToolFeedbackRatingLabel,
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
import { CheckCircle2, Star } from 'lucide-react';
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
  const [hoveredRating, setHoveredRating] = useState<FreeToolFeedbackRating | null>(null);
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
    setHoveredRating(null);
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

    if (result.ok) {
      recordFreeToolFeedbackCooldown(tool, 'submitted');
    }
    if (activeSession !== sessionIdRef.current) return;
    if (result.ok) {
      setSubmitState('submitted');
    } else {
      setSubmitState('error');
    }
  }

  const activeStar = hoveredRating ?? rating;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent data-testid="free-tool-feedback-dialog" className="sm:max-w-[400px]">
        <DialogHeader>
          <DialogTitle>
            {trigger === 'post_export' ? 'Cum ți s-a părut instrumentul?' : 'Trimite feedback'}
          </DialogTitle>
          <DialogDescription>
            Acordă o notă pentru {toolNameRo}. Trimitem doar nota și răspunsul tău, fără datele
            planului.
          </DialogDescription>
        </DialogHeader>

        {submitState === 'submitted' ? (
          <>
            <DialogBody className="py-5">
              <div
                role="status"
                data-testid="free-tool-feedback-success"
                className="flex items-start gap-3 rounded-lg border border-success-border bg-success p-3.5 text-sm text-success-foreground"
              >
                <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
                <p>Mulțumim! Feedbackul tău ne ajută să îmbunătățim instrumentul.</p>
              </div>
            </DialogBody>
            <DialogFooter className="mt-4">
              <Button type="button" autoFocus onClick={() => handleOpenChange(false)}>
                Închide
              </Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={handleSubmit}>
            <DialogBody className="space-y-4">
              <div className="space-y-2">
                <span id={ratingLabelId} className="sr-only">
                  Notă de la 1 la 5 stele
                </span>
                <div
                  role="group"
                  aria-labelledby={ratingLabelId}
                  onMouseLeave={() => setHoveredRating(null)}
                  className="flex items-center justify-between gap-1.5"
                >
                  {FREE_TOOL_FEEDBACK_RATINGS.map((option) => {
                    const filled = activeStar !== null && option.value <= activeStar;
                    const selected = rating === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-label={option.label}
                        aria-pressed={selected}
                        data-testid={`free-tool-feedback-rating-${option.value}`}
                        onMouseEnter={() => setHoveredRating(option.value)}
                        onClick={() => {
                          setRating(option.value);
                          if (submitState === 'error') setSubmitState('idle');
                        }}
                        className={cn(
                          'flex h-12 flex-1 items-center justify-center rounded-lg border transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          filled
                            ? 'border-warning-border bg-warning/55 text-warning-foreground'
                            : 'border-border bg-card text-muted-foreground/55 hover:border-input hover:bg-secondary/50'
                        )}
                      >
                        <Star
                          className={cn(
                            'size-6 transition-transform',
                            filled && 'fill-warning-border text-warning-foreground',
                            selected && 'scale-105'
                          )}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      </button>
                    );
                  })}
                </div>
                <p
                  aria-live="polite"
                  data-testid="free-tool-feedback-rating-label"
                  className={cn(
                    'text-xs transition-colors',
                    activeStar ? 'font-medium text-foreground' : 'text-muted-foreground'
                  )}
                >
                  {activeStar
                    ? getFreeToolFeedbackRatingLabel(activeStar)
                    : 'Alege de la 1 la 5 stele'}
                </p>
              </div>

              {rating !== null && (
                <div
                  data-testid="free-tool-feedback-details"
                  className="space-y-3.5 border-t border-row-rule pt-4"
                >
                  <div className="space-y-1.5">
                    <Label htmlFor={messageId}>{getFreeToolFeedbackMessagePrompt(rating)}</Label>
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
                      className="rounded-lg border border-destructive-border bg-destructive-soft px-3 py-2 text-xs text-destructive-foreground"
                    >
                      Nu am putut trimite feedbackul acum. Ne poți scrie direct la{' '}
                      <a href="mailto:contact@ssmusor.ro" className="font-medium underline">
                        contact@ssmusor.ro
                      </a>
                      .
                    </p>
                  )}
                </div>
              )}
            </DialogBody>

            <DialogFooter className="mt-6 gap-2.5">
              <Button type="button" variant="ghost" onClick={() => handleOpenChange(false)}>
                Renunță
              </Button>
              {rating !== null && (
                <Button
                  type="submit"
                  data-testid="free-tool-feedback-submit"
                  disabled={submitState === 'submitting'}
                >
                  {submitState === 'submitting' ? 'Se trimite…' : 'Trimite'}
                </Button>
              )}
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
