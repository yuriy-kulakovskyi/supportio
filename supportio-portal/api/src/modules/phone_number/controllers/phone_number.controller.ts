import { Controller, Get, Query, UseGuards } from '@nestjs/common';

import {
  type SearchAvailableNumbersDto,
  searchAvailableNumbersSchema,
} from '@modules/phone_number/application/handlers/dto/search-available-numbers.dto';
import {
  AvailableNumberDto,
  toAvailableNumberDto,
} from '@modules/phone_number/application/handlers/presenters/available-number.presenter';
import { SearchAvailableNumbersUseCase } from '@modules/phone_number/application/usecases/search-available-numbers.usecase';
import { AuthGuard } from '@presentation/guards/auth.guard';
import { ZodValidationPipe } from '@shared/pipes/zod-validation.pipe';

@Controller('phone-numbers')
@UseGuards(AuthGuard)
export class PhoneNumberController {
  constructor(
    private readonly searchAvailableNumbers: SearchAvailableNumbersUseCase,
  ) {}

  @Get('available')
  async getAvailableNumbers(
    @Query(new ZodValidationPipe(searchAvailableNumbersSchema))
    query: SearchAvailableNumbersDto,
  ): Promise<AvailableNumberDto[]> {
    const numbers = await this.searchAvailableNumbers.execute(query);
    return numbers.map(toAvailableNumberDto);
  }
}
