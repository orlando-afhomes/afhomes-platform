import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { formatValue, type GraphData } from "./graph-model";

/** The same numbers as a table: the accessible twin of every graph. */
export function GraphTable({ title, data }: { title: string; data: GraphData }) {
  return (
    <Table>
      <TableCaption className="tw:sr-only">{`${title}: data`}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead scope="col">{data.categoryLabel}</TableHead>
          {data.series.map((series) => (
            <TableHead key={series.key} scope="col" className="tw:text-right">
              {series.label}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {data.categories.map((category, index) => (
          <TableRow key={category.key}>
            <TableHead scope="row">{category.label}</TableHead>
            {data.series.map((series) => (
              <TableCell key={series.key} className="tw:text-right tw:tabular-nums">
                {formatValue(series.values[index] ?? 0, data.format)}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
