import { readFile } from 'node:fs/promises';
import { Controller, HttpCode, Post, UploadedFile } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Access } from '../core/access.js';
import { badField } from '../core/errors.js';
import { discard, maxList, requireFile, SingleFile, type UploadedFileInfo } from '../files/uploads.js';
import { ListProblem } from './list-problem.js';
import { readList } from './read-list.js';

@ApiTags('Listas')
@Controller('o/:slug/admin/lists')
@Access('author')
export class ListsController {
  /** Convierte una hoja de Excel o un CSV en filas de texto, para revisarlas antes de usarlas. No guarda nada. */
  @Post()
  @HttpCode(200)
  @SingleFile(maxList)
  async read(@UploadedFile() upload?: UploadedFileInfo): Promise<{ rows: string[][] }> {
    const file = requireFile(upload);
    try {
      return { rows: readList(await readFile(file.path)) };
    } catch (error) {
      throw error instanceof ListProblem ? badField('file', error.message) : error;
    } finally {
      await discard(file);
    }
  }
}
