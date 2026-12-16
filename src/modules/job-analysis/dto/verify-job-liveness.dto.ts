import { IsUrl } from 'class-validator';

export class VerifyJobLivenessDto {
  @IsUrl(
    { protocols: ['http', 'https'], require_protocol: true },
    { message: 'url harus berupa tautan http/https yang valid' },
  )
  readonly url!: string;
}
