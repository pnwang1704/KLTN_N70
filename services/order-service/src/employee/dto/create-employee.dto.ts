import { IsString, IsNotEmpty, IsOptional, IsBoolean, IsArray, IsNumber } from 'class-validator';

export class CreateEmployeeDto {
  @IsString()
  @IsNotEmpty()
  branchId: string;

  @IsOptional()
  @IsString()
  employeeCode?: string;

  @IsString()
  @IsNotEmpty()
  fullName: string;

  @IsString()
  @IsNotEmpty()
  role: string; // 'CASHIER' | 'BARISTA' | 'WAITER' | 'MANAGER'

  @IsString()
  @IsNotEmpty()
  pinCode: string;

  @IsOptional()
  @IsString()
  salaryType?: string; // 'HOURLY' | 'MONTHLY'

  @IsOptional()
  @IsNumber()
  hourlyRate?: number;

  @IsOptional()
  @IsNumber()
  monthlySalary?: number;

  @IsOptional()
  @IsNumber()
  defaultAllowance?: number;

  @IsOptional()
  @IsString()
  bankName?: string;

  @IsOptional()
  @IsString()
  bankAccount?: string;

  @IsOptional()
  @IsString()
  avatarUrl?: string;

  @IsOptional()
  @IsArray()
  faceDescriptor?: number[];

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
