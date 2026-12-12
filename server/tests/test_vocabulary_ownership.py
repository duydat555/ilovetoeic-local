"""Run real handlers with a transaction recorder; never imports app DB or user data."""
import ast
from contextlib import contextmanager
from datetime import datetime
import json
from pathlib import Path
from typing import List, Literal, Optional
import unittest
from fastapi import Depends, HTTPException
from pydantic import BaseModel, Field

class Recorder:
    def __init__(self, owners):
        self.owners = owners
        self.writes = []
        self.sql = []
    @contextmanager
    def transaction(self):
        yield self
    @contextmanager
    def cursor(self):
        yield self
    def execute(self, sql, params=()):
        self.sql.append(sql)
        if sql.lstrip().startswith('SELECT'):
            self.rows = [{'id': key, 'user_id': self.owners[key]} for key in params if key in self.owners]
        else:
            self.writes.append((sql, params))
    def executemany(self, sql, values):
        self.writes.extend((sql, value) for value in values)
    def fetchall(self):
        return self.rows

class VocabularyOwnershipTests(unittest.TestCase):
    def setUp(self):
        self.db = Recorder({'foreign': 'other', 'mine': 'student'})
        tree = ast.parse((Path(__file__).parents[1]/'app/routers/user_data.py').read_text())
        names = {'VocabularyPayload','VocabularyBatchPayload','_lock_vocabulary_owners','save_vocabulary','save_vocabulary_batch'}
        nodes = [n for n in tree.body if getattr(n,'name',None) in names]
        for node in nodes:
            if isinstance(node, ast.FunctionDef): node.decorator_list=[]
        self.ns=dict(BaseModel=BaseModel,Field=Field,List=List,Literal=Literal,Optional=Optional,datetime=datetime,json=json,Depends=Depends,get_current_user=lambda:None,HTTPException=HTTPException,db=self.db,parse_datetime=lambda value:datetime.fromisoformat(value))
        exec(compile(ast.Module(body=nodes,type_ignores=[]),'<vocabulary handlers>','exec'),self.ns)
    def payload(self, key):
        return self.ns['VocabularyPayload'](id=key,word=key,meaningVi='kiểm thử')
    def test_foreign_single_write_is_rejected_before_mutation(self):
        with self.assertRaises(HTTPException) as exc:
            self.ns['save_vocabulary']('foreign',self.payload('foreign'),{'id':'student'})
        self.assertEqual(exc.exception.status_code,404)
        self.assertEqual(self.db.writes,[])
    def test_foreign_batch_is_rejected_without_partial_writes(self):
        payload=self.ns['VocabularyBatchPayload'](items=[self.payload('mine'),self.payload('foreign')])
        with self.assertRaises(HTTPException): self.ns['save_vocabulary_batch'](payload,{'id':'student'})
        self.assertEqual(self.db.writes,[])
    def test_owner_can_save_with_transaction_lock_and_collision_guard(self):
        self.assertEqual(self.ns['save_vocabulary']('mine',self.payload('mine'),{'id':'student'}),{'success':True})
        self.assertIn('FOR UPDATE',self.db.sql[0])
        self.assertEqual(len(self.db.writes),1)
        self.assertIn('IF(user_id = VALUES(user_id)',self.db.writes[0][0])
