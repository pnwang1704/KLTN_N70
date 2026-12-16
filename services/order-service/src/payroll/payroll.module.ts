import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PayrollSetting } from './entities/payroll-setting.entity';
import { PayrollPeriod } from './entities/payroll-period.entity';
import { PayrollItem } from './entities/payroll-item.entity';
import { Employee } from '../employee/entities/employee.entity';
import { Attendance } from '../attendance/entities/attendance.entity';
import { Expense } from '../order/entities/expense.entity';
import { Shift } from '../shift/entities/shift.entity';
import { CustomerModule } from '../customer/customer.module';
import { PayrollService } from './payroll.service';
import { PayrollExportService } from './payroll-export.service';
import { PayrollController } from './payroll.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      PayrollSetting,
      PayrollPeriod,
      PayrollItem,
      Employee,
      Attendance,
      Expense,
      Shift,
    ]),
    CustomerModule,
  ],
  controllers: [PayrollController],
  providers: [PayrollService, PayrollExportService],
  exports: [PayrollService],
})
export class PayrollModule {}
