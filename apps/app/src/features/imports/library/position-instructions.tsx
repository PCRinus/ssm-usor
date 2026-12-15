import { Checkbox } from '@ssm-usor/ui/components/checkbox';
import { useState } from 'react';

import { SourceButton } from '../review-parts';
import type { SourceRequest } from '../source-dialog';
import {
  assignmentTitle,
  instructionSources,
  joinNames,
  type LibraryPost,
  type ProposedPosition,
  type RowState,
  sourceArticles,
  undecidedReasons,
} from './library-model';

export function PositionInstructions({
  position,
  post,
  rows,
  readOnly,
  titleOf,
  onSource,
  onToggle,
}: {
  position: ProposedPosition;
  post: LibraryPost | undefined;
  rows: RowState[];
  readOnly: boolean;
  titleOf: (key: string) => string | undefined;
  onSource: (source: SourceRequest) => void;
  onToggle: (row: RowState, post: LibraryPost, checked: boolean) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const name = post?.name ?? position.clientPost ?? position.post;
  const assigned = (row: RowState) =>
    !!post && row.posts.some((id) => id === post.id || id === post.jobPositionId);
  const selected = rows.filter(assigned).map(assignmentTitle);
  const quotes = [...new Set(position.citations.map(({ quote }) => quote))];
  return (
    <li className="grid min-w-0 gap-1 py-3 wrap-anywhere first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <span className="font-semibold">
          {name}
          {position.variant && ` · ${position.variant}`}
        </span>
        <SourceButton
          outlined={false}
          label="Vezi tematica"
          accessibleName={`Vezi tematica pentru ${name}`}
          sources={position.citations}
          onOpen={() => onSource({ title: name, sources: position.citations })}
        />
      </div>
      {quotes.map((quote) => (
        <q key={quote}>{quote}</q>
      ))}
      {[...new Set(undecidedReasons(position, titleOf))].map((reason) => (
        <span key={reason}>{reason}</span>
      ))}
      {post ? (
        <>
          <p className="font-medium">
            {selected.length
              ? `La acest post: ${joinNames(selected)}`
              : 'Nicio instrucțiune aleasă pentru acest post.'}
          </p>
          {!readOnly && rows.length > 0 && (
            <details onToggle={(event) => setExpanded(event.currentTarget.open)}>
              <summary className="cursor-pointer font-medium text-primary">
                {selected.length ? 'Schimbă instrucțiunile' : 'Alege instrucțiunile'}
              </summary>
              {expanded && (
                <fieldset
                  className="mt-2 grid min-w-0 gap-1.5"
                  aria-label={`Instrucțiuni pentru ${name}`}
                >
                  {rows.map((row) => {
                    const { instruction } = row;
                    const sources = instructionSources(instruction);
                    const title = assignmentTitle(row);
                    return (
                      <div
                        key={instruction.key}
                        className="flex flex-wrap items-center justify-between gap-x-3 rounded-md border bg-card px-3 py-2 text-foreground"
                      >
                        <label className="flex min-w-0 flex-1 basis-52 cursor-pointer items-start gap-2">
                          <Checkbox
                            className="mt-1"
                            aria-label={title}
                            checked={assigned(row)}
                            onCheckedChange={(checked) => onToggle(row, post, checked === true)}
                          />
                          <span className="grid min-w-0">
                            <span className="font-medium">{title}</span>
                            <span className="text-xs text-muted-foreground">
                              {[
                                sources.length > 1 && 'Prima sursă',
                                instruction.number,
                                sourceArticles(instruction.sourceNumbers),
                                row.usesLibrary && 'Din bibliotecă',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          </span>
                        </label>
                        <SourceButton
                          outlined={false}
                          accessibleName={`Vezi în document: ${title}`}
                          sources={sources}
                          onOpen={() => onSource({ title: instruction.writtenTitle, sources })}
                        />
                      </div>
                    );
                  })}
                </fieldset>
              )}
            </details>
          )}
        </>
      ) : (
        !readOnly &&
        rows.length > 0 && (
          <p>
            Verifică postul la fiecare instrucțiune cu „Alege posturile” sau „Schimbă posturile”.
          </p>
        )
      )}
    </li>
  );
}
