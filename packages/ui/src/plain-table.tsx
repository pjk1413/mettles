import type { ReactNode } from "react";

export function PlainTable({ label, columns, rows }: {
  label: string;
  columns: readonly [string, ...string[]];
  rows: ReadonlyArray<readonly [ReactNode, ...ReactNode[]]>;
}) {
  const [, ...rest] = columns;
  return (
    <table aria-label={label} className="plain-table" role="table">
      <thead role="rowgroup">
        <tr role="row">{columns.map((heading, index) => (
          <th key={index} scope="col" role="columnheader">{heading || <span className="screen-reader-text">Feature</span>}</th>
        ))}</tr>
      </thead>
      <tbody role="rowgroup">
        {rows.map(([name, ...cells], index) => (
          <tr key={index} role="row">
            <th scope="row" role="rowheader">{name}</th>
            {cells.map((cell, column) => (
              <td key={column} role="cell">
                <span aria-hidden="true" className="stacked-label">{rest[column]}</span>
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
