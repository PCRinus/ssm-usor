import { Checkbox } from '@ssm-usor/ui/components/checkbox';
import { useState } from 'react';

import { SourceButton } from '../review-parts';
import type { SourceRequest } from '../source-dialog';
import {
  type AssignmentGroup,
  assignmentTitle,
  instructionSources,
  joinNames,
  type LibraryPost,
  matchesPost,
  type ProposedPosition,
  type RowState,
  sourceArticles,
  undecidedReasons,
} from './library-model';

export function PositionInstructions({
  position,
  post,
  groups,
  readOnly,
  titleOf,
  onSource,
  onToggle,
}: {
  position: ProposedPosition;
  post: LibraryPost | undefined;
  groups: AssignmentGroup[];
  readOnly: boolean;
  titleOf: (key: string) => string | undefined;
  onSource: (source: SourceRequest) => void;
  onToggle: (group: AssignmentGroup, post: LibraryPost, checked: boolean) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const name = post?.name ?? position.clientPost ?? position.post;
  const assigned = (row: RowState) => !!post && row.posts.some((id) => matchesPost(id, post));
  const selected = groups
    .filter((group) => group.rows.some(assigned))
    .map((group) => assignmentTitle(group.primary));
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
      {undecidedReasons(position, titleOf).map((reason) => (
        <span key={reason}>{reason}</span>
      ))}
      {post ? (
        <>
          <p className="font-medium">
            {selected.length
              ? `La acest post: ${joinNames(selected)}`
              : 'Nicio instrucțiune aleasă pentru acest post.'}
          </p>
          {!readOnly && groups.length > 0 && (
            <details onToggle={(event) => setExpanded(event.currentTarget.open)}>
              <summary className="cursor-pointer font-medium text-primary">
                {selected.length ? 'Schimbă instrucțiunile' : 'Alege instrucțiunile'}
              </summary>
              {expanded && (
                <fieldset
                  className="mt-2 grid min-w-0 gap-1.5"
                  aria-label={`Instrucțiuni pentru ${name}`}
                >
                  {groups.map((group) => {
                    const row = group.primary;
                    const { instruction } = row;
                    const sources = group.rows.flatMap((each) =>
                      instructionSources(each.instruction)
                    );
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
                            checked={group.rows.some(assigned)}
                            onCheckedChange={(checked) => onToggle(group, post, checked === true)}
                          />
                          <span className="grid min-w-0">
                            <span className="font-medium">{title}</span>
                            <span className="text-xs text-muted-foreground">
                              {[
                                group.rows.length === 1 && sources.length > 1 && 'Prima sursă',
                                ...group.rows.map(({ instruction: entry }) =>
                                  [
                                    entry.number,
                                    sourceArticles(entry.sourceNumbers),
                                    ...entry.flags.flatMap((f) =>
                                      f.kind === 'empty_article'
                                        ? [`Art. ${f.number} fără text`]
                                        : []
                                    ),
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')
                                ),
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
        groups.length > 0 && (
          <p>
            Verifică postul la fiecare instrucțiune cu „Alege posturile” sau „Schimbă posturile”.
          </p>
        )
      )}
    </li>
  );
}
