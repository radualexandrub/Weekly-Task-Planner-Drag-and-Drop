import { DialogRef } from '@angular/cdk/dialog';
import { Component, inject, signal } from '@angular/core';
import {
  ImportError,
  ImportMode,
  MAX_IMPORT_BYTES,
  ParsedImport,
  parseImport,
} from '../import-export';

export interface ImportDialogResult extends ParsedImport {
  mode: ImportMode;
}

@Component({
  selector: 'app-import-dialog',
  templateUrl: './import-dialog.html',
  styleUrl: './import-dialog.css',
})
export class ImportDialog {
  private readonly ref = inject(DialogRef);

  protected readonly importMode = signal<ImportMode>('add');
  protected readonly parsed = signal<ParsedImport | null>(null);
  protected readonly error = signal('');
  protected readonly fileName = signal('');

  /** Selects how the parsed export will be merged when the user confirms. */
  protected setMode(mode: ImportMode): void {
    this.importMode.set(mode);
  }

  /** Validates and parses the selected JSON file, reporting errors in the dialog. */
  protected async onFileChange(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    this.parsed.set(null);
    this.error.set('');
    this.fileName.set(file?.name ?? '');
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      this.error.set('The file is too large. Maximum size is 2 MB.');
      return;
    }
    try {
      const result = parseImport(await file.text());
      this.parsed.set(result);
    } catch (caught) {
      this.error.set(caught instanceof ImportError
        ? caught.message
        : 'The file could not be read.');
    }
  }

  /** Closes the dialog with the parsed data and selected mode, if available. */
  protected submit(): void {
    const parsed = this.parsed();
    if (!parsed) return;
    this.ref.close({ ...parsed, mode: this.importMode() } satisfies ImportDialogResult);
  }

  /** Closes the dialog without returning data, leaving the planner unchanged. */
  protected cancel(): void {
    this.ref.close();
  }
}
