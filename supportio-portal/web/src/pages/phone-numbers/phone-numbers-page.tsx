import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router';
import { toast } from 'react-toastify';

import { listPhoneNumbers } from '@shared/api/portal-api';
import type {
  AvailableNumber,
  PhoneNumber,
} from '@shared/api/portal-api.interfaces';
import {
  listAgents,
  releasePhoneNumber,
  rentPhoneNumber,
  searchAvailableNumbers,
} from '@shared/api/telephony-api';
import { RENT_COUNTRIES } from '@shared/config/agent.constants';
import { errorMessage } from '@shared/lib/errors';
import { formatDate } from '@shared/lib/format';
import { useAsync } from '@shared/lib/use-async';
import { primaryButton, secondaryButton } from '@shared/ui/button';
import { ConfirmButton } from '@shared/ui/confirm-button';
import { DataGrid } from '@shared/ui/data-grid';
import type { ColDef, ICellRendererParams } from '@shared/ui/data-grid';
import { FIELD, FIELD_LABEL } from '@shared/ui/form';
import { SearchIcon } from '@shared/ui/icons';
import {
  EmptyState,
  LoadState,
  PageHeader,
  Panel,
  Pill,
} from '@shared/ui/page';

interface NumberRow extends PhoneNumber {
  agentName: string | null;
}

async function loadNumbers(): Promise<NumberRow[]> {
  const [numbers, agents] = await Promise.all([
    listPhoneNumbers(),
    listAgents(),
  ]);
  const names = new Map(agents.map((agent) => [agent.id, agent.name]));
  return numbers
    .filter((number) => !number.releasedAt)
    .map((number) => ({
      ...number,
      agentName: number.agentId ? (names.get(number.agentId) ?? null) : null,
    }));
}

export function PhoneNumbersPage() {
  const numbers = useAsync(loadNumbers, []);
  const [releasing, setReleasing] = useState<string | null>(null);

  const release = async (row: NumberRow) => {
    setReleasing(row.id);
    try {
      await releasePhoneNumber(row.id);
      toast.success(`${row.number} released.`);
      numbers.reload();
    } catch (error) {
      toast.error(errorMessage(error, 'The number could not be released.'));
    } finally {
      setReleasing(null);
    }
  };

  const columns = useMemo<ColDef<NumberRow>[]>(
    () => [
      {
        field: 'number',
        headerName: 'Number',
        flex: 1,
        minWidth: 160,
        cellClass: 'font-mono',
      },
      {
        headerName: 'Agent',
        flex: 1,
        minWidth: 180,
        cellRenderer: ({ data }: ICellRendererParams<NumberRow>) =>
          !data ? null : data.agentId ? (
            <Link
              className="font-medium text-accent"
              to={`/agents/${data.agentId}`}
            >
              {data.agentName ?? 'Agent'}
            </Link>
          ) : (
            <Pill tone="warning">No agent</Pill>
          ),
      },
      {
        headerName: 'Rented',
        width: 150,
        valueGetter: ({ data }) => (data ? formatDate(data.rentedAt) : ''),
      },
      {
        headerName: '',
        width: 220,
        sortable: false,
        cellRenderer: ({ data }: ICellRendererParams<NumberRow>) =>
          data ? (
            <div className="flex h-full items-center">
              {data.agentId ? (
                <span className="text-xs text-muted">
                  Remove its agent to release
                </span>
              ) : (
                <ConfirmButton
                  busy={releasing === data.id}
                  label="Release"
                  onConfirm={() => void release(data)}
                />
              )}
            </div>
          ) : null,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [releasing],
  );

  return (
    <>
      <PageHeader
        description="The numbers your agents answer. Released numbers stop working at once."
        title="Phone numbers"
      />
      <Panel
        badge={numbers.data ? `${numbers.data.length} active` : undefined}
        title="Your numbers"
      >
        {!numbers.data ? (
          <LoadState error={numbers.error} onRetry={numbers.reload} />
        ) : numbers.data.length ? (
          <DataGrid columns={columns} rows={numbers.data} />
        ) : (
          <EmptyState
            description="Search below and rent a number, then give it an agent to answer calls."
            title="No numbers yet"
          />
        )}
      </Panel>
      <RentNumberPanel onRented={numbers.reload} />
    </>
  );
}

function RentNumberPanel({ onRented }: { onRented: () => void }) {
  const [country, setCountry] = useState<string>(RENT_COUNTRIES[0].value);
  const [areaCode, setAreaCode] = useState('');
  const [contains, setContains] = useState('');
  const [results, setResults] = useState<AvailableNumber[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [renting, setRenting] = useState<string | null>(null);

  const search = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSearching(true);
    try {
      setResults(
        await searchAvailableNumbers({
          country,
          areaCode: areaCode.trim() || undefined,
          contains: contains.trim() || undefined,
        }),
      );
    } catch (error) {
      toast.error(errorMessage(error, 'Numbers could not be searched.'));
    } finally {
      setSearching(false);
    }
  };

  const rent = async (number: string) => {
    setRenting(number);
    try {
      await rentPhoneNumber(number);
      toast.success(`${number} is now yours.`);
      setResults((current) =>
        current ? current.filter((item) => item.number !== number) : current,
      );
      onRented();
    } catch (error) {
      toast.error(errorMessage(error, 'The number could not be rented.'));
    } finally {
      setRenting(null);
    }
  };

  return (
    <Panel
      description="Find a local number in the United States or Canada."
      title="Rent a number"
    >
      <form
        className="grid gap-3 rounded-lg border border-line bg-surface p-4 md:grid-cols-[1fr_1fr_1fr_auto] md:items-end"
        onSubmit={(event) => void search(event)}
      >
        <label className={FIELD_LABEL}>
          Country
          <select
            className={FIELD}
            onChange={(event) => setCountry(event.target.value)}
            value={country}
          >
            {RENT_COUNTRIES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className={FIELD_LABEL}>
          <span>
            Area code <span className="font-normal text-muted">(optional)</span>
          </span>
          <input
            className={FIELD}
            inputMode="numeric"
            maxLength={3}
            onChange={(event) => setAreaCode(event.target.value)}
            placeholder="e.g. 415"
            value={areaCode}
          />
        </label>
        <label className={FIELD_LABEL}>
          <span>
            Contains <span className="font-normal text-muted">(optional)</span>
          </span>
          <input
            className={FIELD}
            maxLength={10}
            onChange={(event) => setContains(event.target.value)}
            placeholder="e.g. 555"
            value={contains}
          />
        </label>
        <button className={secondaryButton} disabled={searching} type="submit">
          <SearchIcon size={16} />
          {searching ? 'Searching…' : 'Search'}
        </button>
      </form>

      {results &&
        (results.length ? (
          <ul className="mt-4 divide-y divide-line rounded-lg border border-line">
            {results.map((item) => (
              <li
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                key={item.number}
              >
                <div className="min-w-0">
                  <span className="font-mono text-sm font-medium">
                    {item.number}
                  </span>
                  <span className="ml-3 text-[13px] text-muted">
                    {[item.locality, item.region, item.country]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                </div>
                <button
                  className={primaryButton}
                  disabled={renting !== null}
                  onClick={() => void rent(item.number)}
                  type="button"
                >
                  {renting === item.number ? 'Renting…' : 'Rent'}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-sm text-muted">
            No numbers match. Try another area code or fewer digits.
          </p>
        ))}
    </Panel>
  );
}
