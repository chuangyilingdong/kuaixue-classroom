import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('首页不展示模型用量信息，账号入口使用头像组件',()=>{
  const home=readFileSync(new URL('../src/ui/Home.jsx',import.meta.url),'utf8');
  const app=readFileSync(new URL('../src/ui/App.jsx',import.meta.url),'utf8');
  const learning=readFileSync(new URL('../src/ui/LearningView.jsx',import.meta.url),'utf8');
  assert.doesNotMatch(home,/course\.models/);
  assert.match(app,/UserAvatar/);
  assert.doesNotMatch(learning,/打开创易灵动账号/);
});


test('课程详情对旧服务缺失的可选数组字段做降级，不因单个课程崩溃',()=>{
  const detail=readFileSync(new URL('../src/ui/CourseDetail.jsx',import.meta.url),'utf8');
  const courses=readFileSync(new URL('../src/data/courses.js',import.meta.url),'utf8');
  assert.match(detail,/Array\.isArray\(detail\?\.galleryImages\)/);
  assert.match(detail,/Array\.isArray\(detail\?\.introImages\)/);
  assert.match(detail,/Array\.isArray\(detail\?\.learningObjectives\)/);
  assert.match(detail,/Array\.isArray\(detail\?\.steps\)/);
  assert.match(detail,/Array\.isArray\(detail\?\.permittedDeliveryModes\)/);
  assert.match(detail,/Array\.isArray\(item\?\.models\)/);
  assert.match(courses,/Array\.isArray\(item\.learningObjectives\) \? item\.learningObjectives : \[\]/);
});
