/**
 * Exportação genérica de tabelas para PDF ou XLS.
 * As páginas fornecem apenas colunas e valores; este módulo trata do formato final.
 */
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

export type ExportColumn<T> = {
  header: string;
  value: (row: T) => string | number | null | undefined;
};

export type ExportFormat = "pdf" | "xls";

export function exportRows<T>(
  rows: T[],
  columns: ExportColumn<T>[],
  title: string,
  format: ExportFormat,
) {
  // Mantém a escolha do formato fora das páginas que originam a exportação.
  if (format === "xls") {
    exportRowsToXls(rows, columns, title);
    return;
  }

  exportRowsToPdf(rows, columns, title);
}

function exportRowsToXls<T>(
  rows: T[],
  columns: ExportColumn<T>[],
  title: string,
) {
  const table = buildTableHtml(rows, columns);
  const html = `<!doctype html><html><head><meta charset="utf-8" /></head><body><h1>${escapeHtml(
    title,
  )}</h1>${table}</body></html>`;
  const blob = new Blob([html], {
    type: "application/vnd.ms-excel;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${slugify(title)}.xls`;
  link.click();
  URL.revokeObjectURL(url);
}

function exportRowsToPdf<T>(
  rows: T[],
  columns: ExportColumn<T>[],
  title: string,
) {
  // O formato horizontal acomoda melhor tabelas operacionais com várias colunas.
  const document = new jsPDF({
    orientation: "landscape",
    unit: "pt",
    format: "a4",
  });
  const generatedAt = new Date().toLocaleString("pt-PT");

  document.setFontSize(14);
  document.text(title, 40, 36);
  document.setFontSize(9);
  document.text(`Gerado em ${generatedAt}`, 40, 52);

  autoTable(document, {
    head: [columns.map((column) => column.header)],
    body: rows.map((row) =>
      columns.map((column) => String(column.value(row) ?? "")),
    ),
    startY: 68,
    margin: { left: 40, right: 40 },
    styles: {
      cellPadding: 4,
      fontSize: 7,
      overflow: "linebreak",
      valign: "top",
    },
    headStyles: {
      fillColor: [243, 244, 246],
      textColor: [17, 24, 39],
      lineColor: [209, 213, 219],
      lineWidth: 0.5,
    },
    bodyStyles: {
      lineColor: [209, 213, 219],
      lineWidth: 0.5,
    },
    alternateRowStyles: {
      fillColor: [249, 250, 251],
    },
  });

  document.save(`${slugify(title)}.pdf`);
}

function buildTableHtml<T>(rows: T[], columns: ExportColumn<T>[]) {
  const headers = columns
    .map((column) => `<th>${escapeHtml(column.header)}</th>`)
    .join("");
  const body = rows
    .map(
      (row) =>
        `<tr>${columns
          .map((column) => `<td>${escapeHtml(String(column.value(row) ?? ""))}</td>`)
          .join("")}</tr>`,
    )
    .join("");

  return `<table><thead><tr>${headers}</tr></thead><tbody>${body}</tbody></table>`;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
