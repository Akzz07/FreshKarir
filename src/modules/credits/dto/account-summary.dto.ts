export class AccountSummaryDto {
  readonly totalBalance: number;
  readonly heldBalance: number;
  readonly availableBalance: number;
  readonly currency: string;

  constructor(partial: Partial<AccountSummaryDto>) {
    this.totalBalance = partial.totalBalance ?? 0;
    this.heldBalance = partial.heldBalance ?? 0;
    this.availableBalance = partial.availableBalance ?? 0;
    this.currency = partial.currency ?? 'CREDIT';
  }
}
