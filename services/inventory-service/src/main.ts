import { types } from 'pg';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';

// Neon PostgreSQL chạy GMT/UTC: luôn parse cột `timestamp without time zone` (OID 1114) theo UTC
types.setTypeParser(1114, (val: string) => (val ? new Date(`${val.replace(' ', 'T')}Z`) : null));

async function bootstrap() {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, {
    transport: Transport.RMQ,
    options: {
      urls: [process.env.RABBITMQ_URL || 'amqp://user:password@localhost:5672'],
      queue: 'inventory_queue',
      queueOptions: {
        durable: false
      },
    },
  });
  await app.listen();
}
bootstrap();
