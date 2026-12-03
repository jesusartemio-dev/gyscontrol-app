import { tieneRol } from '@/lib/auth/roles'
import React from 'react'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { redirect } from 'next/navigation'
import PersonalClient from '@/components/PersonalClient'
import type { RolUsuario } from '@/types/modelos'

// El rol `rrhh` es el que habilita esta pantalla: es la gente que mantiene las
// fichas. Va por rol y no por la sección `administracion` a propósito —
// administración ve asistencia y los catálogos de cargos, pero la ficha con
// sueldos es de RRHH, y quien deba entrar lleva el rol puesto.
const ALLOWED_ROLES: RolUsuario[] = ['admin', 'gerente', 'rrhh']

export default async function PersonalPage() {
  const session = await getServerSession(authOptions)

  if (!session || !tieneRol(session, ALLOWED_ROLES)) {
    redirect('/')
  }

  return <PersonalClient />
}
