import { Input } from '@ssm-usor/ui/components/input';
import { cn } from '@ssm-usor/ui/lib/utils';
import { useEffect, useRef, useState } from 'react';

import { clamp } from '../geometry';

export interface NumericDraftInputProps {
  id: string;
  value: number | null;
  min: number;
  max?: number;
  step?: number;
  placeholder?: string;
  allowEmpty?: boolean;
  snap?: (v: number) => number;
  className?: string;
  onCommit: (next: number | null) => void;
}

export function NumericDraftInput({
  id,
  value,
  min,
  max,
  step,
  placeholder,
  allowEmpty = false,
  snap,
  className,
  onCommit,
}: NumericDraftInputProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const draftRef = useRef<string | null>(null);
  const skipCommitOnBlurRef = useRef(false);

  const commit = (raw: string) => {
    draftRef.current = null;
    const trimmed = raw.trim();
    if (trimmed === '') {
      if (allowEmpty && value !== null) {
        onCommit(null);
      }
      setDraft(null);
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setDraft(null);
      return;
    }
    const snapped = snap ? snap(parsed) : parsed;
    const clamped = clamp(snapped, min, max ?? Number.POSITIVE_INFINITY);
    if (clamped !== value) {
      onCommit(clamped);
    }
    setDraft(null);
  };

  const commitRef = useRef(commit);
  useEffect(() => {
    commitRef.current = commit;
  });

  useEffect(() => {
    return () => {
      if (!skipCommitOnBlurRef.current && draftRef.current !== null) {
        commitRef.current(draftRef.current);
      }
    };
  }, []);

  return (
    <Input
      id={id}
      type="number"
      min={min}
      max={max}
      step={step}
      placeholder={placeholder}
      className={cn('h-9 text-sm md:text-sm', className)}
      value={draft ?? (value == null ? '' : String(value))}
      onFocus={() => {
        skipCommitOnBlurRef.current = false;
        const initialText = value == null ? '' : String(value);
        draftRef.current = initialText;
        setDraft(initialText);
      }}
      onChange={(e) => {
        draftRef.current = e.target.value;
        setDraft(e.target.value);
      }}
      onBlur={() => {
        if (skipCommitOnBlurRef.current) {
          skipCommitOnBlurRef.current = false;
          draftRef.current = null;
          setDraft(null);
          return;
        }
        if (draftRef.current !== null) commit(draftRef.current);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          skipCommitOnBlurRef.current = true;
          draftRef.current = null;
          setDraft(null);
          e.currentTarget.blur();
        }
      }}
    />
  );
}
