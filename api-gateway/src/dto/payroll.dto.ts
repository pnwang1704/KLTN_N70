import {
  IsArray,
  IsBoolean,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export class UpdatePayrollSettingsDto {
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(31)
  standardWorkDays?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(16)
  standardHoursPerDay?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(240)
  otMinThresholdMinutes?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(5)
  otMultiplierWeekday?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(5)
  otMultiplierWeekend?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(5)
  otMultiplierHoliday?: number;

  @IsOptional()
  @IsBoolean()
  requireOtApproval?: boolean;

  @IsOptional()
  @IsBoolean()
  fullTimeMaxOneDayPerDate?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  freeLateCountPerMonth?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  latePenaltyAmount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  earlyLeavePenaltyAmount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  attendanceBonusAmount?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(31)
  attendanceBonusMinDays?: number;

  @IsOptional()
  @IsNumber()
  @Min(8)
  @Max(24)
  maxShiftHoursAnomaly?: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  holidayDates?: string[];
}

export class ReopenPayrollDto {
  @IsString()
  reason: string;
}

export class RejectAnomalyDto {
  @IsOptional()
  @IsString()
  reason?: string;
}
