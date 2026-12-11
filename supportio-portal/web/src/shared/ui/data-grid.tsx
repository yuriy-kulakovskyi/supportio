import {
  ClientSideRowModelModule,
  ModuleRegistry,
  themeQuartz,
} from 'ag-grid-community';
import type { ColDef, RowClickedEvent } from 'ag-grid-community';
import { AgGridReact } from 'ag-grid-react';

ModuleRegistry.registerModules([ClientSideRowModelModule]);

// Matches the design's tables: quiet grey header, hairline rows.
const gridTheme = themeQuartz.withParams({
  accentColor: '#2563EB',
  backgroundColor: '#FFFFFF',
  borderColor: '#EEF0F3',
  fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
  fontSize: 14,
  foregroundColor: '#111827',
  headerBackgroundColor: '#FAFAFB',
  headerFontSize: 12,
  headerFontWeight: 500,
  headerTextColor: '#6B7280',
  rowHoverColor: '#FAFAFB',
  wrapperBorderRadius: 8,
});

export type { ColDef, ICellRendererParams } from 'ag-grid-community';

export function DataGrid<T>({
  rows,
  columns,
  onRowClick,
  rowHeight = 56,
}: {
  rows: T[];
  columns: ColDef<T>[];
  onRowClick?: (row: T) => void;
  rowHeight?: number;
}) {
  return (
    <div className="w-full">
      <AgGridReact<T>
        columnDefs={columns}
        defaultColDef={{ sortable: true, resizable: true }}
        domLayout="autoHeight"
        onRowClicked={
          onRowClick
            ? (event: RowClickedEvent<T>) =>
                event.data && onRowClick(event.data)
            : undefined
        }
        rowClass={onRowClick ? 'cursor-pointer' : undefined}
        rowData={rows}
        rowHeight={rowHeight}
        suppressCellFocus
        theme={gridTheme}
      />
    </div>
  );
}
