import { Controller, Get, Post, Put, Body, Param, Query, Inject, Req, Headers } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { JwtService } from '@nestjs/jwt';
import { firstValueFrom, timeout } from 'rxjs';
import { Roles } from './common/decorators/roles.decorator';
import { Public } from './common/decorators/public.decorator';

@Controller('employees')
export class EmployeeController {
  constructor(
    @Inject('ORDER_SERVICE') private readonly orderClient: ClientProxy,
    private readonly jwtService: JwtService,
  ) {}

  private buildActor(req: any) {
    return {
      userId: req?.user?.sub || req?.user?.id,
      username: req?.user?.username || req?.user?.name,
      role: req?.user?.role,
      branchId: req?.user?.branchId ? String(req.user.branchId) : null,
    };
  }

  @Public()
  @Get()
  async getEmployees(
    @Req() req: any,
    @Headers('authorization') authHeader?: string,
    @Query('branchId') queryBranchId?: string,
    @Query('isActive') isActive?: string,
  ) {
    let isPrivileged = false;
    let decodedActor: any = undefined;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const decoded: any = this.jwtService.verify(authHeader.slice(7).trim());
        if (decoded?.role === 'ADMIN' || decoded?.role === 'MANAGER') {
          isPrivileged = true;
          decodedActor = {
            userId: decoded.sub || decoded.id,
            username: decoded.username || decoded.name,
            role: decoded.role,
            branchId: decoded.branchId ? String(decoded.branchId) : null,
          };
        }
      } catch {}
    }

    const branchId =
      decodedActor?.role === 'MANAGER' && decodedActor?.branchId
        ? decodedActor.branchId
        : queryBranchId || req.user?.branchId || '1';

    const list: any[] = await firstValueFrom(
      this.orderClient
        .send('get_employees', {
          branchId,
          isActive: isActive !== undefined ? isActive === 'true' || isActive === '1' : undefined,
          actor: decodedActor,
        })
        .pipe(timeout(8000)),
    );

    if (isPrivileged || !Array.isArray(list)) {
      return list;
    }

    // Ẩn tuyệt đối mã PIN, số tài khoản ngân hàng và mức lương khi gọi từ Kiosk công khai / không phải ADMIN-MANAGER
    return list.map(
      ({
        pinCode,
        pinFailedAttempts,
        pinLockedUntil,
        bankAccount,
        bankName,
        hourlyRate,
        monthlySalary,
        defaultAllowance,
        ...safe
      }) => safe,
    );
  }

  @Roles('ADMIN', 'MANAGER', 'CASHIER')
  @Get('next-code')
  getNextEmployeeCode(@Req() req: any, @Query('branchId') queryBranchId?: string) {
    const actor = this.buildActor(req);
    const branchId =
      actor.role === 'MANAGER' && actor.branchId
        ? actor.branchId
        : queryBranchId || req.user?.branchId;
    return this.orderClient.send('get_next_employee_code', { branchId });
  }

  @Roles('ADMIN', 'MANAGER')
  @Get(':id')
  getEmployee(@Req() req: any, @Param('id') id: string) {
    return this.orderClient.send('get_employee', { id, actor: this.buildActor(req) });
  }

  @Roles('ADMIN', 'MANAGER')
  @Post()
  createEmployee(@Body() dto: any, @Req() req: any) {
    const actor = this.buildActor(req);
    const branchId =
      actor.role === 'MANAGER' && actor.branchId
        ? actor.branchId
        : dto.branchId !== undefined
          ? dto.branchId
          : req.user?.branchId;
    return this.orderClient.send('create_employee', {
      ...dto,
      branchId,
      actor,
    });
  }

  @Roles('ADMIN', 'MANAGER')
  @Put(':id')
  updateEmployee(@Req() req: any, @Param('id') id: string, @Body() dto: any) {
    return this.orderClient.send('update_employee', {
      id,
      dto,
      actor: this.buildActor(req),
    });
  }

  @Roles('ADMIN', 'MANAGER')
  @Put(':id/face')
  registerFace(@Req() req: any, @Param('id') id: string, @Body() dto: any) {
    return this.orderClient.send('update_employee_face', {
      id,
      descriptor: dto.descriptor,
      avatarBase64: dto.avatarBase64,
      actor: this.buildActor(req),
    });
  }
}
