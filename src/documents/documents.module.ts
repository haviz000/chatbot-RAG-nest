import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { DocumentsController } from './documents.controller';
import { DocumentsService } from './documents.service';
import { QueueModule } from '../queue/queue.module';

@Module({
  imports: [
    MulterModule.register({
      storage: undefined, // pakai memory storage (default) supaya file.buffer tersedia
    }),
    QueueModule,
  ],
  controllers: [DocumentsController],
  providers: [DocumentsService],
  exports: [DocumentsService],
})
export class DocumentsModule {}
