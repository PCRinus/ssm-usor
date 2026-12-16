import { TableCell, TableRow } from '@ssm-usor/ui/components/table';
import type { UseQueryResult } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ListTable } from './list-table';

type List = { items: string[] };

function Table({ items, isPlaceholderData }: { items: string[]; isPlaceholderData: boolean }) {
  return (
    <ListTable
      query={{ data: { items }, isPlaceholderData } as UseQueryResult<List, Error>}
      testId="table"
      label="Rânduri"
      columns={['Nume']}
      empty="Niciun rând"
      row={(item) => (
        <TableRow key={item}>
          <TableCell>{item}</TableCell>
        </TableRow>
      )}
    />
  );
}

const skeleton = () => screen.getByTestId('table').querySelector('[data-slot="skeleton"]');

describe('ListTable', () => {
  it('says the list is empty only once the list asked for has answered', () => {
    const { rerender } = render(<Table items={[]} isPlaceholderData />);
    expect(screen.queryByText('Niciun rând')).toBeNull();
    expect(skeleton()).toBeTruthy();

    rerender(<Table items={[]} isPlaceholderData={false} />);
    expect(screen.getByText('Niciun rând')).toBeTruthy();
    expect(skeleton()).toBeNull();
  });

  it('keeps the earlier rows in view while another page loads', () => {
    render(<Table items={['Alfa']} isPlaceholderData />);
    expect(screen.getByText('Alfa')).toBeTruthy();
    expect(skeleton()).toBeNull();
  });
});
