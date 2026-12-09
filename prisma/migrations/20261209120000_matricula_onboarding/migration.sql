-- Onboarding do aluno (spec 2026-12-09-onboarding-aluno).
-- AlterTable
ALTER TABLE `matriculas` ADD COLUMN `onboarding_em` DATETIME(3) NULL,
    ADD COLUMN `tarefa_onboarding_id` VARCHAR(191) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `matriculas_tarefa_onboarding_id_key` ON `matriculas`(`tarefa_onboarding_id`);

-- AddForeignKey
ALTER TABLE `matriculas` ADD CONSTRAINT `matriculas_tarefa_onboarding_id_fkey` FOREIGN KEY (`tarefa_onboarding_id`) REFERENCES `tarefas`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- Quem não está ativo numa turma aberta já passou do onboarding: fica como realizado.
UPDATE `matriculas` m
  JOIN `turmas` t ON t.`id` = m.`turma_id`
  SET m.`onboarding_em` = m.`criado_em`
  WHERE m.`situacao` <> 'ativa' OR t.`situacao` NOT IN ('planejada', 'em_andamento');
