import { Injectable, UnauthorizedException, Logger, OnModuleInit, ConflictException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { RpcException } from '@nestjs/microservices';
import { User, UserRole } from './entities/user.entity';
import { CreateUserDto, LoginDto, ToggleUserStatusDto } from './dto/auth.dto';

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(User)
    private userRepository: Repository<User>,
    private jwtService: JwtService,
  ) {}

  async onModuleInit() {
    await this.seedDefaultUsers();
  }

  private async seedDefaultUsers() {
    const adminExists = await this.userRepository.findOne({ where: { username: 'admin' } });
    if (!adminExists) {
      this.logger.log('Seeding default admin user...');
      const hashedPassword = await bcrypt.hash('admin123', 10);
      const admin = this.userRepository.create({
        username: 'admin',
        password: hashedPassword,
        fullName: 'Super Admin',
        role: UserRole.ADMIN,
      });
      await this.userRepository.save(admin);
      this.logger.log('Default admin seeded successfully (admin / admin123).');
    }

    const cashierExists = await this.userRepository.findOne({ where: { username: 'thungancn1' } });
    if (!cashierExists) {
      this.logger.log('Seeding default cashier user (thungancn1)...');
      const hashedPassword = await bcrypt.hash('123456', 10);
      const cashier = this.userRepository.create({
        username: 'thungancn1',
        password: hashedPassword,
        fullName: 'Thu ngân Quầy 1',
        role: UserRole.CASHIER,
        branchId: '1',
      });
      await this.userRepository.save(cashier);
      this.logger.log('Default cashier seeded successfully (thungancn1 / 123456).');
    } else if (cashierExists.fullName === 'Nguyễn Văn A') {
      cashierExists.fullName = 'Thu ngân Quầy 1';
      await this.userRepository.save(cashierExists);
      this.logger.log('Updated thungancn1 fullName to "Thu ngân Quầy 1".');
    }
  }

  async createUser(createUserDto: CreateUserDto): Promise<User> {
    const { password, username, ...rest } = createUserDto;
    
    const existing = await this.userRepository.findOne({ where: { username } });
    if (existing) {
      throw new RpcException({ statusCode: 400, message: 'Username already exists' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = this.userRepository.create({
      username,
      password: hashedPassword,
      ...rest,
    });
    
    const savedUser = await this.userRepository.save(user);
    delete (savedUser as any).password;
    return savedUser;
  }

  async getUsers(branchId?: string) {
    const query = this.userRepository.createQueryBuilder('user')
      .select(['user.id', 'user.username', 'user.fullName', 'user.role', 'user.branchId', 'user.isActive', 'user.createdAt']);
    
    if (branchId) {
      query.where('user.branchId = :branchId', { branchId });
    }
    
    query.orderBy('user.createdAt', 'DESC');
    return query.getMany();
  }

  async toggleUserStatus(dto: ToggleUserStatusDto) {
    const user = await this.userRepository.findOne({ where: { id: dto.userId } });
    if (!user) {
      throw new RpcException({ statusCode: 404, message: 'User not found' });
    }
    
    user.isActive = dto.isActive;
    const savedUser = await this.userRepository.save(user);
    delete (savedUser as any).password;
    return savedUser;
  }

  async login(loginDto: LoginDto) {
    const user = await this.userRepository.findOne({ where: { username: loginDto.username } });
    
    if (!user) {
      throw new RpcException({
        statusCode: 401,
        message: 'Tài khoản hoặc mật khẩu không đúng',
      });
    }

    if (!user.isActive) {
      throw new RpcException({
        statusCode: 403,
        message: 'Tài khoản đã bị khóa, vui lòng liên hệ Quản trị viên',
      });
    }

    const isMatch = await bcrypt.compare(loginDto.password, user.password);
    if (!isMatch) {
      throw new RpcException({
        statusCode: 401,
        message: 'Tài khoản hoặc mật khẩu không đúng',
      });
    }

    const payload = { 
      sub: user.id, 
      username: user.username, 
      role: user.role, 
      branchId: user.branchId || '1'
    };

    return {
      accessToken: this.jwtService.sign(payload),
      user: {
        id: user.id,
        username: user.username,
        fullName: user.fullName,
        role: user.role,
        branchId: user.branchId || '1'
      }
    };
  }

  async validateToken(token: string) {
    try {
      const payload = this.jwtService.verify(token);
      return payload;
    } catch (e) {
      throw new UnauthorizedException('Invalid or expired token');
    }
  }
}
