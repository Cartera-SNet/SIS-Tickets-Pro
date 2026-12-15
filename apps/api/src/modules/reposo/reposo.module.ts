import { Global, Module } from '@nestjs/common';
import { ReposoService } from './reposo.service';

@Global()
@Module({
  providers: [ReposoService],
  exports: [ReposoService],
})
export class ReposoModule {}
