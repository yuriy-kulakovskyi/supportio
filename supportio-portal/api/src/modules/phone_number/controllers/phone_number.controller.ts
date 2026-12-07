import {
  Body,
  Controller,
  Get,
  Post,
  Delete,
  Query,
  Param,
  UseGuards,
} from '@nestjs/common';

import { Throttle } from '@nestjs/throttler';

import {
  type SearchAvailableNumbersDto,
  searchAvailableNumbersSchema,
} from '@modules/phone_number/application/handlers/dto/search-available-numbers.dto';
import {
  type RentNumberDto,
  rentNumberSchema,
} from '@modules/phone_number/application/handlers/dto/rent-number.dto';

import {
  AvailableNumberDto,
  toAvailableNumberDto,
} from '@modules/phone_number/application/handlers/presenters/available-number.presenter';

import {
  PhoneNumberDto,
  toPhoneNumberDto,
} from '@modules/phone_number/application/handlers/presenters/phone-number.presenter';

import { SearchAvailableNumbersUseCase } from '@modules/phone_number/application/usecases/search-available-numbers.usecase';
import { RentPhoneNumberUseCase } from '@modules/phone_number/application/usecases/rent-phone-number.usecase';
import { ListPhoneNumbersUseCase } from '@modules/phone_number/application/usecases/list-phone-numbers.usecase';
import { ReleasePhoneNumberUseCase } from '@modules/phone_number/application/usecases/release-phone-number.usecase';

import { AuthGuard } from '@presentation/guards/auth.guard';
import { ZodValidationPipe } from '@shared/pipes/zod-validation.pipe';

import { BusinessId } from '@presentation/decorators/business-id.decorator';

import { BusinessThrottlerGuard } from '@presentation/guards/business-throttler.guard';

import {
  RELEASE_NUMBER_THROTTLE,
  RENT_NUMBER_THROTTLE,
  SEARCH_NUMBERS_THROTTLE,
} from '@presentation/constants/rate-limit.constants';

@Controller('phone-numbers')
// AuthGuard first: the throttler counts per business, which AuthGuard resolves.
@UseGuards(AuthGuard, BusinessThrottlerGuard)
export class PhoneNumberController {
  constructor(
    private readonly searchAvailableNumbers: SearchAvailableNumbersUseCase,
    private readonly rentNumberUseCase: RentPhoneNumberUseCase,
    private readonly listPhoneNumbersUseCase: ListPhoneNumbersUseCase,
    private readonly releasePhoneNumberUseCase: ReleasePhoneNumberUseCase,
  ) {}

  @Get('available')
  @Throttle(SEARCH_NUMBERS_THROTTLE)
  async getAvailableNumbers(
    @Query(new ZodValidationPipe(searchAvailableNumbersSchema))
    query: SearchAvailableNumbersDto,
  ): Promise<AvailableNumberDto[]> {
    const numbers = await this.searchAvailableNumbers.execute(query);
    return numbers.map(toAvailableNumberDto);
  }

  @Post()
  @Throttle(RENT_NUMBER_THROTTLE)
  async rentNumber(
    @Body(new ZodValidationPipe(rentNumberSchema))
    body: RentNumberDto,

    @BusinessId() businessId: string,
  ): Promise<PhoneNumberDto> {
    const phoneNumber = await this.rentNumberUseCase.execute({
      businessId,
      number: body.number,
    });
    return toPhoneNumberDto(phoneNumber);
  }

  @Get()
  async listNumbers(
    @BusinessId() businessId: string,
  ): Promise<PhoneNumberDto[]> {
    const phoneNumbers = await this.listPhoneNumbersUseCase.execute(businessId);
    return phoneNumbers.map(({ phoneNumber, agentId }) =>
      toPhoneNumberDto(phoneNumber, agentId),
    );
  }

  @Delete(':id')
  @Throttle(RELEASE_NUMBER_THROTTLE)
  async releaseNumber(
    @BusinessId() businessId: string,
    @Param('id') phoneNumberId: string,
  ): Promise<PhoneNumberDto> {
    const releasedPhoneNumber = await this.releasePhoneNumberUseCase.execute({
      businessId,
      phoneNumberId,
    });
    return toPhoneNumberDto(releasedPhoneNumber);
  }
}
