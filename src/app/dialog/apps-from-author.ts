import { DialogRef } from '@angular/cdk/dialog';
import { Component, inject } from '@angular/core';

@Component({
  selector: 'app-apps-from-author-dialog',
  templateUrl: './apps-from-author.html',
  styleUrl: './apps-from-author.css',
})
export class AppsFromAuthorDialog {
  private readonly ref = inject(DialogRef);

  protected close(): void {
    this.ref.close();
  }
}
